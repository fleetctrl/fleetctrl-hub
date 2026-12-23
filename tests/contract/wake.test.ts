import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { computers, tasks, wakeRequests } from "@/server/db/schema";
import { TestDevice } from "@/server/testing/device";
import { adminRequest, createTestServer, setupAdmin, TEST_API_URL, type TestServer } from "@/server/testing/server";

let server: TestServer;
let cookie: string;
let target: TestDevice;
let senders: TestDevice[];

const mac = "00:00:5e:00:53:01";
const subnet = "192.168.1.0/24";
const gateway_mac = "00:00:5e:00:53:fe";

const wake = (computerId = target.deviceId) => adminRequest(server, cookie, "POST", "/tasks/wake", { computerId });
const status = async () => (await adminRequest(server, cookie, "GET", "/tasks/wake/" + target.deviceId)).body;
const report = (pc: TestDevice, id: string, state: string, error?: string) =>
    pc.call("PATCH", "/task/" + id, { body: { status: state, error } });
const pending = async (pc: TestDevice) => (await (await pc.call("GET", "/tasks")).json()).tasks;
const setLastConnection = (pc: TestDevice, lastConnection: Date) =>
    server.db.update(computers).set({ lastConnection }).where(eq(computers.id, pc.deviceId ?? ""));

beforeAll(async () => {
    server = await createTestServer();
    cookie = await setupAdmin(server);
    const token = (await adminRequest(server, cookie, "POST", "/enrollment-tokens", { name: "test", remainingUses: -1 })).body.token;
    const fetcher = { request: async (path: string, init?: RequestInit) => server.app.request(path, init) };
    const devices: TestDevice[] = [];
    for (const name of ["target", "sender-1", "sender-2"]) {
        const device = await TestDevice.create(fetcher, TEST_API_URL);
        expect((await device.enroll(token, name)).status).toBe(201);
        devices.push(device);
    }
    [target, ...senders] = devices;
});

afterAll(async () => server.close());

beforeEach(async () => {
    await server.db.delete(wakeRequests);
    await setLastConnection(target, new Date(0));
    for (const sender of senders) expect((await sender.call("POST", "/computer/heartbeat")).status).toBe(200);
});

test("explains why a computer cannot be woken", async () => {
    expect((await wake("unknown")).status).toBe(404);
    expect(await wake()).toMatchObject({ status: 409, body: { error: expect.stringContaining("MAC address") } });
    const network = { mac, subnet, gateway_mac };
    expect((await target.call("PATCH", "/computer/hardware-sync", { body: { network } })).status).toBe(200);
    expect(await wake()).toMatchObject({ status: 409, body: { error: expect.stringContaining("same network") } });
    for (const [index, sender] of senders.entries()) {
        const body = { network: { ...network, mac: "00:00:5e:00:53:1" + index } };
        expect((await sender.call("PATCH", "/computer/hardware-sync", { body })).status).toBe(200);
    }
    expect((await target.call("POST", "/computer/heartbeat")).status).toBe(200);
    expect(await wake()).toMatchObject({ status: 409, body: { error: expect.stringContaining("already online") } });
    expect(await status()).toBeNull();
});

test("PCs on the same network send the packet and the check-in completes the request", async () => {
    const created = await wake();
    expect(created).toMatchObject({ status: 201, body: { status: "PENDING", packetSent: false } });
    expect((await wake()).status).toBe(409);
    expect(await pending(target)).toEqual([]);

    const [first, second] = senders;
    const [task] = await pending(first);
    expect(task).toEqual({ id: expect.any(String), created_at: created.body.createdAt, status: "PENDING", task: "WAKE", task_data: { mac } });
    expect(await pending(second)).toHaveLength(1);
    expect((await report(first, task.id, "SUCCESS")).status).toBe(409);
    expect((await report(first, task.id, "IN_PROGRESS")).status).toBe(200);
    expect((await report(first, task.id, "IN_PROGRESS")).status).toBe(409);
    expect((await report(first, task.id, "SUCCESS")).status).toBe(200);
    expect(await status()).toMatchObject({ status: "PENDING", packetSent: true });

    // Sending packets for others does not occupy the power controls of the sender.
    expect((await adminRequest(server, cookie, "GET", "/tasks/power/" + first.deviceId)).body).toBeNull();

    expect((await target.call("POST", "/computer/heartbeat")).status).toBe(200);
    expect(await status()).toMatchObject({ id: created.body.id, status: "SUCCESS" });
});

test("reports a failed broadcast only when every sender failed", async () => {
    expect((await wake()).status).toBe(201);
    for (const [index, sender] of senders.entries()) {
        const [task] = await pending(sender);
        expect((await report(sender, task.id, "IN_PROGRESS")).status).toBe(200);
        expect((await report(sender, task.id, "ERROR", "no network")).status).toBe(200);
        expect((await status()).status).toBe(index === senders.length - 1 ? "ERROR" : "PENDING");
    }
    expect((await status()).error).toContain("no network");
    expect((await wake()).status).toBe(201);
});

test("an expired request is not sent and can be repeated", async () => {
    const { body } = await wake();
    const [task] = await pending(senders[0]);
    const old = new Date(Date.now() - 6 * 60 * 1000);
    await server.db.update(wakeRequests).set({ createdAt: old }).where(eq(wakeRequests.id, body.id));
    await server.db.update(tasks).set({ createdAt: old }).where(eq(tasks.wakeRequestId, body.id));
    expect(await pending(senders[0])).toEqual([]);
    expect((await report(senders[0], task.id, "IN_PROGRESS")).status).toBe(409);
    expect(await status()).toMatchObject({ status: "ERROR", error: expect.stringContaining("expired") });

    await server.db.update(tasks).set({ status: "SUCCESS" }).where(eq(tasks.id, task.id));
    expect(await status()).toMatchObject({ status: "ERROR", error: expect.stringContaining("didn’t come online") });
    expect((await wake()).status).toBe(201);
});
