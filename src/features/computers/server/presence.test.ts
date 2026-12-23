import { afterAll, beforeAll, expect, test } from "vitest";
import { createTestServer, setupAdmin, TEST_SITE_URL, type TestServer } from "@/server/testing/server";
import { sseReader } from "@/server/testing/sse";
import { computers } from "./schema";
import { recordDisconnect, recordPresence } from "./service";

let server: TestServer;
let cookie: string;
let computerId: string;

beforeAll(async () => {
    server = await createTestServer();
    cookie = await setupAdmin(server);
    [{ id: computerId }] = await server.db.insert(computers).values({ name: "pc" }).returning({ id: computers.id });
});

afterAll(async () => {
    await server.close();
});

test("presence events follow committed heartbeats only", async () => {
    const response = await server.app.request("/admin/computers/presence", { headers: { Cookie: cookie, Origin: TEST_SITE_URL } });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const events = sseReader(response);

    try {
        // Rolled back: Postgres never delivers the notification.
        await server.db.transaction(async (tx) => {
            await recordPresence(tx, computerId);
            tx.rollback();
        }).catch(() => undefined);
        expect(await events.next(1500)).toBeNull();

        const at = await server.db.transaction((tx) => recordPresence(tx, computerId));
        await server.db.transaction((tx) => recordPresence(tx, computerId));
        const event = await events.next(3000);
        expect(event?.event).toBe("presence");
        const updates = JSON.parse(event!.data);
        // Buffered: two heartbeats within one flush interval arrive as one entry with the newest time.
        expect(updates).toHaveLength(1);
        expect(updates[0].id).toBe(computerId);
        expect(updates[0].lastConnection).toBeGreaterThanOrEqual(at.getTime());

        await recordPresence(server.db, computerId, "stream");
        await recordDisconnect(server.db, computerId, "stream", new Date());
        const [offline] = JSON.parse((await events.next(3000))!.data);
        expect(offline.disconnectedAt).toBeGreaterThanOrEqual(offline.lastConnection);

        server.pubsub.simulateReconnect();
        expect((await events.next(3000))?.event).toBe("resync");
    } finally {
        await events.cancel();
    }
});

test("the stream needs a session", async () => {
    expect((await server.app.request("/admin/computers/presence")).status).toBe(401);
});
