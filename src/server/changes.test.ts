import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { user } from "@/features/auth/server/schema";
import { computers } from "@/features/computers/server";
import { recordPresence, updateInventory } from "@/features/computers/server/service";
import { computerGroupMembers, computerGroups } from "@/features/groups/server/schema";
import { queriesAffectedBy } from "@/lib/api/live-updates";
import { CHANGES_CHANNEL } from "./changes";
import { queryRows } from "./db/raw";
import { adminRequest, createTestServer, setupAdmin, TEST_SITE_URL, type TestServer } from "./testing/server";
import { sseReader } from "./testing/sse";

/** Tables without triggers, because the dashboard doesn't show them. */
const NOT_SHOWN = [
    "account", "dpop_jti", "enrollment_requests", "files", "refresh_tokens", "session", "two_factor", "verification",
];

let server: TestServer;
let cookie: string;
let computerId: string;
let announced: string[] = [];

/** Topics announced by `action`. */
async function changesOf(action: () => Promise<object | void>) {
    announced = [];
    await action();
    // PGlite delivers notifications with the next query at the latest.
    await server.db.execute(sql`select 1`);
    return [...new Set(announced)].sort();
}

beforeAll(async () => {
    server = await createTestServer();
    cookie = await setupAdmin(server);
    [{ id: computerId }] = await server.db.insert(computers).values({ name: "pc" }).returning({ id: computers.id });
    await server.pglite.listen(CHANGES_CHANNEL, (change) => announced.push(change));
});

afterAll(async () => {
    await server.close();
});

test("every table shown in the dashboard announces changes of a topic the UI knows", async () => {
    const tables = await queryRows<{ name: string }>(server.db, sql`
        select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal)
        order by 1`);
    expect(tables.map((table) => table.name)).toEqual(NOT_SHOWN);

    const topics = await queryRows<{ topic: string }>(server.db, sql`
        select distinct split_part(encode(tgargs, 'escape'), '\\000', 1) as topic
        from pg_trigger where not tgisinternal and tgnargs = 1`);
    expect(topics.length).toBeGreaterThan(5);
    expect(topics.filter(({ topic }) => queriesAffectedBy(topic).length === 0)).toEqual([]);
    expect(queriesAffectedBy("computer:1")).toContainEqual(["computers", "detail", "1"]);
});

test("heartbeats are silent and inventory announces only what changed", async () => {
    const report = (data: Parameters<typeof updateInventory>[3]) => () => server.db.transaction((tx) =>
        updateInventory(tx, server.events, computerId, data, { legacyPresence: false }));
    const applications = [{ name: "7-Zip", scope: "machine" }];

    expect(await changesOf(() => recordPresence(server.db, computerId))).toEqual([]);
    expect(await changesOf(report({ os: "Windows 11", details: { applications } })))
        .toEqual([`computer:${computerId}`, "computers", "software"]);
    expect(await changesOf(report({ os: "Windows 11", details: { applications } }))).toEqual([`computer:${computerId}`]);
});

test("cascades are announced and rolled-back changes are not", async () => {
    const [group] = await server.db.insert(computerGroups).values({ displayName: "Office" }).returning();
    const [other] = await server.db.insert(computers).values({ name: "other" }).returning();
    await server.db.insert(computerGroupMembers).values({ groupId: group.id, computerId: other.id });

    const remove = async () => {
        await server.db.delete(computers).where(eq(computers.id, other.id));
    };
    expect(await changesOf(() => server.db.transaction(async (tx) => {
        await tx.delete(computers).where(eq(computers.id, other.id));
        tx.rollback();
    }).catch(() => undefined))).toEqual([]);
    expect(await changesOf(remove)).toEqual(["computers", "groups"]);
});

test("the stream pushes all topics to administrators and only computers to other users", async () => {
    const credentials = { email: "reader@fleet.test", password: "correct-horse-battery" };
    expect((await adminRequest(server, cookie, "POST", "/users", { ...credentials, name: "Reader", role: "user" })).status)
        .toBeLessThan(300);
    const signIn = await server.app.request("/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: TEST_SITE_URL },
        body: JSON.stringify(credentials),
    });
    const readerCookie = signIn.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
    const open = async (value: string) => sseReader(await server.app.request("/admin/computers/presence", {
        headers: { Cookie: value },
    }));
    const admin = await open(cookie);
    const reader = await open(readerCookie);
    try {
        // Let both subscriptions start.
        await server.db.execute(sql`select 1`);
        await server.db.transaction(async (tx) => {
            await tx.insert(computerGroups).values({ displayName: "Lab" });
            await tx.update(computers).set({ name: "renamed" }).where(eq(computers.id, computerId));
            await tx.update(user).set({ name: "Renamed" }).where(eq(user.email, credentials.email));
        });
        const topics = async (events: typeof admin) => {
            const event = await events.next(3000);
            expect(event?.event).toBe("changes");
            return JSON.parse(event!.data).sort();
        };
        expect(await topics(admin)).toEqual(["computers", "groups", "users"]);
        expect(await topics(reader)).toEqual(["computers"]);
    } finally {
        await Promise.all([admin.cancel(), reader.cancel()]);
    }
});
