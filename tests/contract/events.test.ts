import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { getRequestListener } from "@hono/node-server";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { afterAll, beforeAll, expect, test } from "vitest";
import { isComputerOnline } from "@/features/computers/server";
import { deviceEventStream } from "@/features/tasks/server/events";
import { computers, tasks } from "@/server/db/schema";
import { TestDevice } from "@/server/testing/device";
import { adminRequest, createTestServer, setupAdmin, TEST_API_URL, type TestServer } from "@/server/testing/server";
import { sseReader } from "@/server/testing/sse";

const GRACE_MS = 200;

let server: TestServer;
let cookie: string;
let device: TestDevice;
let deviceId: string;
let http: Server;

const sync = (method: string, computerId: string) =>
    adminRequest(server, cookie, method, "/tasks/sync" + (method === "GET" ? "/" + computerId : ""), method === "POST" ? { computerId } : undefined);
const report = (id: string, status: string, error?: string) => device.call("PATCH", "/task/" + id, { body: { status, error } });
const isOnline = async () => {
    const [row] = await server.db.select().from(computers).where(eq(computers.id, deviceId));
    return isComputerOnline(row);
};

beforeAll(async () => {
    server = await createTestServer();
    cookie = await setupAdmin(server);
    const token = (await adminRequest(server, cookie, "POST", "/enrollment-tokens", { name: "test", remainingUses: 1 })).body.token;
    device = await TestDevice.create({ request: async (path, init) => server.app.request(path, init) }, TEST_API_URL);
    expect((await device.enroll(token, "pc")).status).toBe(201);
    if (!device.deviceId) throw new Error("Missing device ID");
    deviceId = device.deviceId;

    // The stream with a short grace period behind a real socket, to cover how a lost connection is noticed.
    const app = new Hono().get("/events", (c) => deviceEventStream(c, server, deviceId, GRACE_MS));
    http = createServer(getRequestListener(app.fetch, { overrideGlobalObjects: false }));
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
});

afterAll(async () => {
    http.closeAllConnections();
    http.close();
    await new Promise((resolve) => setTimeout(resolve, 2 * GRACE_MS));
    await server.close();
});

async function connect() {
    const abort = new AbortController();
    // SAFETY: a server listening on a TCP port always has an AddressInfo.
    const { port } = http.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}/events`, { signal: abort.signal });
    return { events: sseReader(response), close: () => abort.abort() };
}

test("a client without an event stream is too old for SYNC tasks", async () => {
    expect((await sync("POST", "unknown")).status).toBe(404);
    expect(await sync("POST", deviceId)).toMatchObject({ status: 409, body: { error: expect.stringContaining("offline") } });
    expect((await device.call("POST", "/computer/heartbeat")).status).toBe(200);
    expect(await sync("POST", deviceId)).toMatchObject({ status: 409, body: { error: expect.stringContaining("too old") } });
});

test("GET /events needs a device and announces new tasks right away", async () => {
    expect((await server.app.request("/events")).status).toBe(401);
    const response = await device.call("GET", "/events");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const events = sseReader(response);
    try {
        expect(await events.next(1000)).toEqual({ event: "tasks", data: "{}" });
        expect(await events.next(300)).toBeNull();

        const { status, body } = await sync("POST", deviceId);
        expect(status).toBe(201);
        expect(await events.next(1000)).toEqual({ event: "tasks", data: "{}" });
        expect((await sync("POST", deviceId)).status).toBe(409);
        expect(await (await device.call("GET", "/tasks")).json())
            .toEqual({ tasks: [{ id: body.id, created_at: body.createdAt, status: "PENDING", task: "SYNC" }] });
        expect((await report(body.id, "IN_PROGRESS")).status).toBe(200);
        expect((await report(body.id, "IN_PROGRESS")).status).toBe(409);

        // Installing applications takes longer than a power action.
        await server.db.update(tasks).set({ startedAt: new Date(Date.now() - 30 * 60 * 1000) }).where(eq(tasks.id, body.id));
        expect((await sync("GET", deviceId)).body).toMatchObject({ id: body.id, status: "IN_PROGRESS" });

        // An unfinished synchronization blocks neither a new one nor a restart.
        const next = await sync("POST", deviceId);
        expect(next.status).toBe(201);
        expect((await adminRequest(server, cookie, "POST", "/tasks/power", { computerId: deviceId, taskType: "RESTART" })).status).toBe(201);
        expect((await report(next.body.id, "IN_PROGRESS")).status).toBe(200);
        expect((await report(next.body.id, "ERROR", "winget failed")).status).toBe(200);
        expect((await sync("GET", deviceId)).body).toMatchObject({ status: "ERROR", error: "winget failed" });
    } finally {
        await events.cancel();
    }
});

test("a dropped connection marks the PC offline unless it comes back in time", async () => {
    const first = await connect();
    expect((await first.events.next(1000))?.event).toBe("tasks");
    first.close();
    const second = await connect();
    expect((await second.events.next(1000))?.event).toBe("tasks");
    await new Promise((resolve) => setTimeout(resolve, 2 * GRACE_MS));
    expect(await isOnline()).toBe(true);

    second.close();
    await expect.poll(isOnline, { timeout: 3000 }).toBe(false);
    expect((await device.call("POST", "/computer/heartbeat")).status).toBe(200);
    expect(await isOnline()).toBe(true);
});
