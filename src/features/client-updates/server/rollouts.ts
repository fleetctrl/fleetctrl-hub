import { and, eq, lte, or, desc, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { computers, isOnline } from "@/features/computers/server";
import { snapshotGroupMembers } from "@/features/groups/server";
import type { Database } from "@/server/db/client";
import { DomainError } from "@/server/http/errors";
import type { actionSchema, reportSchema, startSchema } from "../contract";
import { automation, clientUpdates, reports, rollouts, targets } from "./schema";
import { advertised, isMsiInstaller, setActiveClientUpdate } from "./service";
import { versionSortKey } from "@/server/version-sort-key";

// Read the candidate and stable fallback in a single snapshot.
export async function offer(db: Database, computerId: string) {
    const eligible = db
        .select({ id: rollouts.updateId })
        .from(rollouts)
        .innerJoin(targets, eq(targets.rolloutId, rollouts.id))
        .leftJoin(automation, eq(automation.runId, rollouts.id))
        .where(
            and(
                eq(targets.computerId, computerId),
                eq(rollouts.paused, false),
                or(eq(rollouts.managed, false), eq(automation.runId, rollouts.id)),
                lte(targets.wave, rollouts.wave),
            ),
        );
    const [row] = await db
        .select({
            id: clientUpdates.id,
            version: clientUpdates.version,
            hash: clientUpdates.hash,
            fileName: clientUpdates.fileName,
            mimeType: clientUpdates.mimeType,
        })
        .from(clientUpdates)
        .where(or(eq(clientUpdates.isActive, true), inArray(clientUpdates.id, eligible)))
        .orderBy(desc(clientUpdates.versionSortKey))
        .limit(1);
    return row && advertised(row);
}

export async function startRollout(db: Database, input: z.infer<typeof startSchema>, managed = false) {
    return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('client-rollout-settings'))`);
        if (!managed && (await tx.select().from(automation)).length)
            throw new DomainError("Turn off automatic updates before starting a manual pilot");
        const [candidate] = await tx
            .select()
            .from(clientUpdates)
            .where(eq(clientUpdates.id, input.updateId))
            .for("update");
        const [stable] = await tx.select().from(clientUpdates).where(eq(clientUpdates.isActive, true));
        if (!candidate || !isMsiInstaller(candidate) || (stable && candidate.versionSortKey <= stable.versionSortKey))
            throw new DomainError("Select an MSI newer than stable");
        const group = await snapshotGroupMembers(tx, input.groupId, input.dynamic);
        const fleet = await tx.select({ computerId: computers.id }).from(computers).orderBy(computers.id);
        const pilot = fleet.filter((c) => group.has(c.computerId));
        if (!pilot.length) throw new DomainError("Select a non-empty pilot group");
        const [run] = await tx
            .insert(rollouts)
            .values({ updateId: candidate.id, managed, automatic: input.automatic })
            .returning();
        let remaining = Math.max(1, Math.ceil(fleet.length / 4) - pilot.length);
        const rows = fleet.map(({ computerId }) => ({
            computerId,
            rolloutId: run.id,
            wave: group.has(computerId) ? 0 : remaining-- > 0 ? 1 : 2,
        }));
        for (let i = 0; i < rows.length; i += 1000) await tx.insert(targets).values(rows.slice(i, i + 1000));
        return run.id;
    });
}

export async function progress(db: Database) {
    const [run] = await db.select().from(rollouts);
    const [release] = await db
        .select()
        .from(clientUpdates)
        .where(run ? eq(clientUpdates.id, run.updateId) : eq(clientUpdates.isActive, true));
    if (!release) return null;
    const rows = await db
        .select({
            id: computers.id,
            name: computers.name,
            version: computers.clientVersion,
            inventoryAt: computers.lastInventoryAt,
            last: computers.lastConnection,
            disconnected: computers.disconnectedAt,
            wave: targets.wave,
            report: reports,
        })
        .from(computers)
        .leftJoin(targets, eq(targets.computerId, computers.id))
        .leftJoin(reports, and(eq(reports.computerId, computers.id), eq(reports.updateId, release.id)))
        .where(run ? and(eq(targets.rolloutId, run.id), lte(targets.wave, run.wave)) : undefined)
        .orderBy(computers.name);
    const now = Date.now();
    const devices = rows.map(({ id, name, version, inventoryAt, last, disconnected, report, wave }) => {
        const online = isOnline({ lastConnection: last?.getTime(), disconnectedAt: disconnected?.getTime() }, now);
        // All three timestamps are recorded by Hub. A device can report an install
        // or inventory before its first heartbeat and may go offline immediately.
        const checkedIn =
            !!run && wave === run.wave && [last, inventoryAt, report?.reportedAt].some((at) => at && at >= run.since);
        const recent = report && (!inventoryAt || report.reportedAt >= inventoryAt);
        const installed = version && versionSortKey(version) === release.versionSortKey;
        const status =
            installed && !recent
                ? "installed"
                : !recent && report?.status === "installed"
                  ? "pending"
                  : (report?.status ?? (installed ? "installed" : online ? "pending" : "offline"));
        return {
            id,
            name,
            version,
            online,
            checkedIn,
            status,
            wave,
            message: report?.message,
            at: report?.reportedAt.getTime(),
            retryAt: report?.retryAt?.getTime(),
        };
    });
    const participants = devices.filter((device) => device.checkedIn);
    const installed = participants.filter((device) => device.status === "installed").length;
    const wave = {
        participants: participants.length,
        installed,
        waiting: devices.filter((device) => device.wave === run?.wave && !device.checkedIn).length,
        ready: participants.length > 0 && installed * 100 >= participants.length * 98,
    };
    return {
        version: release.version,
        devices,
        wave,
        run: run && { ...run, since: run.since.getTime(), resumedAt: run.resumedAt?.getTime() },
    };
}

export async function changeRollout(db: Database, input: z.infer<typeof actionSchema>) {
    return db.transaction(async (tx) => {
        const condition = and(eq(rollouts.id, input.id), eq(rollouts.wave, input.wave));
        const [run] = await tx.select().from(rollouts).where(condition).for("update");
        if (!run) throw new DomainError("Rollout has changed", 409);
        if (input.action === "stop") {
            if (run.managed) await tx.delete(automation).where(eq(automation.runId, run.id));
            await tx.delete(rollouts).where(condition);
        } else if (input.action === "advance") {
            if (run.managed || run.paused || run.wave >= 2) throw new DomainError("Cannot advance this rollout");
            await tx
                .update(rollouts)
                .set({ wave: run.wave + 1, since: new Date(), resumedAt: null })
                .where(condition);
        } else
            await tx
                .update(rollouts)
                .set({ paused: input.action === "pause", resumedAt: input.action === "resume" ? new Date() : null })
                .where(condition);
        return null;
    });
}

export async function advanceAutomatic(tx: Database) {
    // Match the lock order of policy changes before locking a rollout for promotion.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('client-rollout-settings'))`);
    const [run] = await tx
        .select()
        .from(rollouts)
        .where(and(eq(rollouts.automatic, true), eq(rollouts.paused, false)))
        .for("update");
    if (!run) return;
    if (run.managed && !(await tx.select().from(automation).where(eq(automation.runId, run.id)).for("update")).length) {
        // Deleting the pilot group cascades to its policy. Retire the now orphaned run.
        await tx.delete(rollouts).where(eq(rollouts.id, run.id));
        return;
    }
    if ((!run.managed && run.wave >= 2) || Date.now() - (run.resumedAt ?? run.since).getTime() < 86400000) return;
    const data = await progress(tx);
    if (!data?.wave.ready || data.devices.some((device) => device.status === "failed")) return;
    const remaining = await tx
        .select({ wave: targets.wave })
        .from(targets)
        .where(eq(targets.rolloutId, run.id))
        .orderBy(desc(targets.wave))
        .limit(1);
    const final = run.wave === remaining[0]?.wave;
    if (final) {
        if (run.managed) {
            await tx.delete(rollouts).where(eq(rollouts.id, run.id));
            await setActiveClientUpdate(tx, run.updateId);
        }
        return;
    }
    await tx
        .update(rollouts)
        .set({ wave: run.wave + 1, since: new Date(), resumedAt: null })
        .where(eq(rollouts.id, run.id));
}

export async function recordReport(
    db: Database,
    computerId: string,
    input: z.infer<typeof reportSchema>,
    version?: string,
) {
    const updateId = input.id.replace(/\.msi$/i, "");
    return db.transaction(async (tx) => {
        const [run] = await tx.select().from(rollouts).where(eq(rollouts.updateId, updateId)).for("update");
        const [release] = await tx.select().from(clientUpdates).where(eq(clientUpdates.id, updateId));
        if (!release || (input.status === "installed" && version !== release.version)) return false;
        if (!release.isActive) {
            if (!run) return false;
            const [member] = await tx
                .select()
                .from(targets)
                .where(
                    and(eq(targets.rolloutId, run.id), eq(targets.computerId, computerId), lte(targets.wave, run.wave)),
                );
            if (!member) return false;
        }
        const values = {
            status: input.status,
            message: input.message ?? null,
            retryAt: input.retryAt ? new Date(input.retryAt) : null,
            reportedAt: new Date(),
        };
        await tx
            .insert(reports)
            .values({ updateId, computerId, ...values })
            .onConflictDoUpdate({ target: [reports.updateId, reports.computerId], set: values });
        if (run && input.status === "failed")
            await tx.update(rollouts).set({ paused: true }).where(eq(rollouts.id, run.id));
        return true;
    });
}
