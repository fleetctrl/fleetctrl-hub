import { eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { snapshotGroupMembers } from "@/features/groups/server";
import type { Database } from "@/server/db/client";
import type { AppDeps } from "@/server/deps";
import type { Job } from "@/server/cron";
import { DomainError } from "@/server/http/errors";
import { versionSortKey } from "@/server/version-sort-key";
import type { automationSchema } from "../contract";
import { automation, clientUpdates, rollouts } from "./schema";
import { checkMsi, githubReleases, storeRelease } from "./packages";
import { startRollout } from "./rollouts";
import { getActiveClientUpdate } from "./service";

export async function getAutomation(db: Database) {
    const [row] = await db.select().from(automation);
    return row
        ? {
              groupId: row.staticId ?? row.dynamicId,
              dynamic: !!row.dynamicId,
              checkedAt: row.checkedAt?.getTime(),
              error: row.error,
          }
        : null;
}

export async function setAutomation(db: Database, input: z.infer<typeof automationSchema>) {
    return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('client-rollout-settings'))`);
        if (!input.enabled) {
            await tx.delete(rollouts).where(eq(rollouts.managed, true));
            await tx.delete(automation).where(eq(automation.slot, 1));
            return null;
        }
        if ((await tx.select().from(rollouts)).length) throw new DomainError("End the current rollout first");
        if (!(await snapshotGroupMembers(tx, input.groupId, input.dynamic)).size)
            throw new DomainError("Choose a non-empty pilot group");
        const values = {
            staticId: input.dynamic ? null : input.groupId,
            dynamicId: input.dynamic ? input.groupId : null,
            checkedAt: null,
            error: null,
        };
        await tx.insert(automation).values(values).onConflictDoUpdate({ target: automation.slot, set: values });
        return null;
    });
}

// The scheduler holds the job lock across replicas. Use a savepoint so a failed
// import can still leave a useful error in the dashboard.
export function releaseJob(deps: AppDeps): Job {
    return {
        name: "client-github-releases",
        schedule: "*/5 * * * *",
        async run(tx) {
            const [settings] = await tx.select().from(automation);
            if (
                !settings ||
                settings.runId ||
                (settings.checkedAt && Date.now() - settings.checkedAt.getTime() < 3600000)
            )
                return;
            const groupId = settings.staticId ?? settings.dynamicId;
            if (!groupId) return;
            let error: string | null = null;
            try {
                const latest = (await githubReleases())
                    .filter((a) => !a.prerelease && !a.version.includes("-"))
                    .sort((a, b) => (versionSortKey(a.version) < versionSortKey(b.version) ? 1 : -1))[0];
                if (!latest) throw new DomainError("No stable Windows release found on GitHub");
                await tx.transaction(async (nested) => {
                    await nested.execute(sql`select pg_advisory_xact_lock(hashtext('client-rollout-settings'))`);
                    const [current] = await nested.select().from(automation).for("update");
                    if (
                        !current ||
                        current.staticId !== settings.staticId ||
                        current.dynamicId !== settings.dynamicId ||
                        current.runId
                    )
                        return;
                    const stable = await getActiveClientUpdate(nested);
                    const key = versionSortKey(latest.version);
                    if (stable && stable.versionSortKey >= key) return;
                    if (!(await snapshotGroupMembers(nested, groupId, !!settings.dynamicId)).size)
                        throw new DomainError("The pilot group has no members");
                    if (!latest.digest?.match(/^sha256:[0-9a-f]{64}$/))
                        throw new DomainError("GitHub did not provide a SHA-256 digest for " + latest.version);
                    const [existing] = await nested
                        .select()
                        .from(clientUpdates)
                        .where(eq(clientUpdates.versionSortKey, key));
                    if (existing) {
                        if ("sha256:" + existing.hash !== latest.digest)
                            throw new DomainError("The local MSI differs from GitHub for " + latest.version);
                        await checkMsi({ ...deps, db: nested }, existing.fileId);
                    }
                    const updateId = existing?.id ?? (await storeRelease({ ...deps, db: nested }, latest));
                    const runId = await startRollout(
                        nested,
                        { groupId, dynamic: !!settings.dynamicId, updateId, automatic: true },
                        true,
                    );
                    await nested.update(automation).set({ runId }).where(eq(automation.slot, 1));
                });
            } catch (e) {
                error = e instanceof DomainError ? e.message : "GitHub check failed. Retrying in one hour.";
            }
            await tx.update(automation).set({ checkedAt: new Date(), error }).where(eq(automation.slot, 1));
        },
    };
}
