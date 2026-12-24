import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { computers, computerGroupMembers, computerGroups, rollouts, files } from "@/server/db/schema";
import { createClientUpdate } from "./service";
import { adminRequest, createTestServer, setupAdmin } from "@/server/testing/server";
import { advanceAutomatic, changeRollout, progress, offer, startRollout, recordReport } from "./rollouts";

afterEach(() => vi.unstubAllGlobals());

test("GitHub import stays inactive and automatic rollout requires a healthy pilot", async () => {
    const server = await createTestServer();
    try {
        const { db } = server;
        const cookie = await setupAdmin(server);
        const msi = Buffer.alloc(1024);
        msi.write("d0cf11e0a1b11ae1", 0, "hex");
        msi.writeUInt16LE(9, 30);
        msi.write("84100c0000000000c000000000000046", 592, "hex");
        const tag = "v3.0.0";
        const asset = { name: "fleetctrl-client-3.0.0.msi", size: msi.length };
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValueOnce(Response.json([{ tag_name: tag, draft: false, body: "test", assets: [asset] }]))
                .mockResolvedValueOnce(new Response(msi)),
        );
        const result = await adminRequest(server, cookie, "POST", "/client-updates/github", { tag });
        expect(result.status).toBe(200);
        const [pilot, other] = await db
            .insert(computers)
            .values([{ name: "Pilot", lastConnection: new Date() }, { name: "Other" }])
            .returning();
        const [group] = await db.insert(computerGroups).values({ displayName: "Pilot" }).returning();
        await db.insert(computerGroupMembers).values({ computerId: pilot.id, groupId: group.id });
        expect(await offer(db, pilot.id)).toBeUndefined();
        const id = await startRollout(db, {
            updateId: result.body,
            groupId: group.id,
            dynamic: false,
            automatic: true,
        });
        await db.insert(computerGroupMembers).values({ computerId: other.id, groupId: group.id });
        expect(await offer(db, other.id)).toBeUndefined();
        expect((await offer(db, pilot.id))?.version).toBe("3.0.0");
        const report = { id: result.body, status: "installed" as const };
        expect(await recordReport(db, other.id, report, "3.0.0")).toBe(false);
        expect(await recordReport(db, pilot.id, report, "2.0.0")).toBe(false);
        await db
            .update(rollouts)
            .set({ since: new Date(0) })
            .where(eq(rollouts.id, id));
        await db.transaction(advanceAutomatic);
        expect(await offer(db, other.id)).toBeUndefined();
        expect(await recordReport(db, pilot.id, report, "3.0.0")).toBe(true);
        await db.transaction(advanceAutomatic);
        expect((await offer(db, other.id))?.version).toBe("3.0.0");
    } finally {
        await server.close();
    }
});

test("automatic updates ignore previews, verify GitHub, expand in waves and promote only a healthy fleet", async () => {
    const server = await createTestServer();
    try {
        const { db } = server;
        const cookie = await setupAdmin(server);
        const admin = (method: string, path: string, body?: object) =>
            adminRequest(server, cookie, method, "/client-updates" + path, body);
        const fleet = await db
            .insert(computers)
            .values(Array.from({ length: 8 }, (_, i) => ({ name: "PC-" + i })))
            .returning();
        const [group] = await db.insert(computerGroups).values({ displayName: "Pilot" }).returning();
        await db.insert(computerGroupMembers).values({ computerId: fleet[0].id, groupId: group.id });
        const job = server.jobs.find((j) => j.name === "client-github-releases");
        if (!job) throw new Error("Missing GitHub job");
        const check = () => db.transaction(job.run);
        const bytes = Buffer.alloc(1024);
        bytes.write("d0cf11e0a1b11ae1", 0, "hex");
        bytes.writeUInt16LE(9, 30);
        bytes.write("84100c0000000000c000000000000046", 592, "hex");
        const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
        const release = (version: string, prerelease: boolean, checksum: string) => ({
            tag_name: "v" + version,
            draft: false,
            prerelease,
            body: "notes",
            assets: [{ name: "fleetctrl-client-" + version + ".msi", size: bytes.length, digest: checksum }],
        });
        const fetch = vi
            .fn()
            .mockResolvedValueOnce(Response.json([release("3.0.0", false, "sha256:" + "0".repeat(64))]))
            .mockResolvedValueOnce(new Response(bytes))
            .mockResolvedValueOnce(
                Response.json([
                    release("4.0.0", true, digest),
                    release("3.9.0-rc.1", false, digest),
                    release("3.0.0", false, digest),
                ]),
            )
            .mockResolvedValueOnce(new Response(bytes));
        vi.stubGlobal("fetch", fetch);
        await check();
        expect(fetch).not.toHaveBeenCalled();
        const enable = () => admin("POST", "/automation", { enabled: true, dynamic: false, groupId: group.id });
        expect((await enable()).status).toBe(200);
        await check();
        expect((await admin("GET", "/automation")).body.error).toContain("integrity");
        expect((await admin("GET", "/all")).body).toHaveLength(0);
        await enable();
        await check();
        expect((await admin("GET", "/automation")).body.error).toBeNull();
        const [run] = await db.select().from(rollouts);
        expect(run.managed).toBe(true);
        expect((await offer(db, fleet[0].id))?.version).toBe("3.0.0");
        expect(await offer(db, fleet[1].id)).toBeUndefined();
        expect((await admin("POST", "/control", { id: run.id, wave: 0, action: "advance" })).status).toBe(400);
        await check();
        expect(fetch).toHaveBeenCalledTimes(4);
        const outcome = { id: run.updateId, status: "installed" as const };
        const advance = async () => {
            await db
                .update(rollouts)
                .set({ since: new Date(0) })
                .where(eq(rollouts.id, run.id));
            await db.transaction(advanceAutomatic);
        };
        for (const count of [1, 2, 8]) {
            const status = (await admin("GET", "/progress")).body;
            expect(status.devices).toHaveLength(count);
            expect((await admin("GET", "/active")).body).toBeNull();
            // Earlier waves cannot promote a completely offline final wave.
            if (count === 8) {
                await advance();
                expect((await admin("GET", "/active")).body).toBeNull();
                await db.update(rollouts).set({ since: new Date() }).where(eq(rollouts.id, run.id));
            }
            const first = status.devices.find((device: { wave: number }) => device.wave === status.run.wave);
            expect(await recordReport(db, first.id, outcome, "3.0.0")).toBe(true);
            await db.transaction(advanceAutomatic);
            expect((await admin("GET", "/progress")).body.run.wave).toBe(status.run.wave);
            await advance();
        }
        expect((await admin("GET", "/active")).body.version).toBe("3.0.0");
        expect((await offer(db, fleet[7].id))?.version).toBe("3.0.0");
        expect(await db.select().from(rollouts)).toHaveLength(0);
        expect((await admin("POST", "/automation", { enabled: false })).status).toBe(200);
        expect((await admin("GET", "/automation")).body).toBeNull();
    } finally {
        await server.close();
    }
});

test("one successful pilot counts after shutdown and resume, while a silent PC waits for connection", async () => {
    const server = await createTestServer();
    try {
        const { db } = server;
        const day = 86400000;
        const since = new Date(Date.now() - 2 * day);
        const before = new Date(since.getTime() - day);
        const after = new Date(since.getTime() + day);
        const [file] = await db
            .insert(files)
            .values({
                objectKey: "files/pilot",
                size: 1,
                sha256: "test",
                originalName: "pilot.msi",
            })
            .returning();
        const updateId = await createClientUpdate(db, { storageId: file.id, version: "3.0.0" });
        const [pilot, silent, next] = await db
            .insert(computers)
            .values([
                { name: "Pilot", lastConnection: before },
                { name: "Unreachable", lastConnection: before, clientVersion: "3.0.0", lastInventoryAt: before },
                { name: "Next" },
            ])
            .returning();
        const [group] = await db.insert(computerGroups).values({ displayName: "Pilot" }).returning();
        await db
            .insert(computerGroupMembers)
            .values([pilot, silent].map((c) => ({ computerId: c.id, groupId: group.id })));
        const id = await startRollout(db, { updateId, groupId: group.id, dynamic: false, automatic: true });
        await db.update(rollouts).set({ since }).where(eq(rollouts.id, id));
        expect((await progress(db))?.wave).toEqual({ participants: 0, waiting: 2, installed: 0, ready: false });
        await db.transaction(advanceAutomatic);
        expect(await offer(db, next.id)).toBeUndefined();

        await db.update(computers).set({ lastConnection: after }).where(eq(computers.id, pilot.id));
        expect((await progress(db))?.wave).toEqual({ participants: 1, waiting: 1, installed: 0, ready: false });
        await db
            .update(computers)
            .set({ clientVersion: "3.0.0", lastInventoryAt: after })
            .where(eq(computers.id, pilot.id));
        await changeRollout(db, { id, wave: 0, action: "pause" });
        await changeRollout(db, { id, wave: 0, action: "resume" });
        const summary = await progress(db);
        expect(summary?.devices.every((d) => !d.online)).toBe(true);
        expect(summary?.wave).toEqual({ participants: 1, waiting: 1, installed: 1, ready: true });
        await db.transaction(advanceAutomatic);
        expect(await offer(db, next.id)).toBeUndefined();
        await db.update(rollouts).set({ resumedAt: after }).where(eq(rollouts.id, id));
        await db.transaction(advanceAutomatic);
        expect((await offer(db, next.id))?.version).toBe("3.0.0");
        expect((await offer(db, silent.id))?.version).toBe("3.0.0");
    } finally {
        await server.close();
    }
});
