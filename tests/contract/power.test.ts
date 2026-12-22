import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { computers, tasks } from "@/server/db/schema";
import { TestDevice } from "@/server/testing/device";
import { adminRequest, createTestServer, signUpAdmin, TEST_API_URL, type TestServer } from "@/server/testing/server";

let server: TestServer;
let cookie: string;
let device: TestDevice;
let other: TestDevice;

const admin = (method: string, path: string, body?: unknown) => adminRequest(server, cookie, method, "/tasks/power" + path, body);
const queue = (taskType: string) => admin("POST", "", { computerId: device.deviceId, taskType });
const report = (id: string, status: string, error?: string) => device.call("PATCH", "/task/" + id, { body: { status, error } });
const pending = async (pc: TestDevice) => (await pc.call("GET", "/tasks")).json();

beforeAll(async () => {
    server = await createTestServer();
    cookie = await signUpAdmin(server);
    const token = (await adminRequest(server, cookie, "POST", "/enrollment-tokens", { name: "test", remainingUses: 2 })).body.token;
    const fetcher = { request: async (path: string, init?: RequestInit) => server.app.request(path, init) };
    device = await TestDevice.create(fetcher, TEST_API_URL);
    other = await TestDevice.create(fetcher, TEST_API_URL);
    expect((await device.enroll(token, "pc")).status).toBe(201);
    expect((await other.enroll(token, "other")).status).toBe(201);
    expect((await device.call("POST", "/computer/heartbeat")).status).toBe(200);
});

afterAll(async () => server.close());

test("only fixed power actions on online computers are allowed", async () => {
    expect((await admin("POST", "", { computerId: "unknown", taskType: "RESTART" })).status).toBe(404);
    expect((await queue("SET_PASSWD")).status).toBe(400);
    expect((await queue("RUN_COMMAND")).status).toBe(400);
    expect((await admin("POST", "", { computerId: device.deviceId, taskType: "SHUTDOWN", taskData: {} })).status).toBe(400);
    if (!other.deviceId) throw new Error("Missing device ID");
    await server.db.update(computers).set({ lastConnection: new Date(0) }).where(eq(computers.id, other.deviceId));
    expect((await admin("POST", "", { computerId: other.deviceId, taskType: "RESTART" })).status).toBe(409);
    expect((await admin("GET", "/" + device.deviceId)).body).toBeNull();
});

test.each(["RESTART", "SHUTDOWN"])("%s goes only to its PC and can be claimed once", async (taskType) => {
    const { status, body } = await queue(taskType);
    expect(status).toBe(201);
    expect(body).toMatchObject({ taskType, status: "PENDING", createdAt: expect.any(Number) });
    expect(await pending(device)).toEqual({ tasks: [{ id: body.id, created_at: body.createdAt, status: "PENDING", task: taskType }] });
    expect(await pending(other)).toEqual({ tasks: [] });
    expect((await other.call("PATCH", "/task/" + body.id, { body: { status: "IN_PROGRESS" } })).status).toBe(500);
    expect((await queue("RESTART")).status).toBe(409);
    expect((await report(body.id, "SUCCESS")).status).toBe(409);
    expect((await report(body.id, "IN_PROGRESS")).status).toBe(200);
    expect((await report(body.id, "IN_PROGRESS")).status).toBe(409);
    expect((await report(body.id, "PENDING")).status).toBe(409);
    expect((await admin("DELETE", "/" + body.id)).status).toBe(409);
    expect((await queue("SHUTDOWN")).status).toBe(409);
    expect(await pending(device)).toEqual({ tasks: [] });
    const result = taskType === "RESTART" ? "SUCCESS" : "ERROR";
    const error = result === "ERROR" ? "Windows rejected shutdown" : undefined;
    expect(await (await report(body.id, result, error)).json()).toEqual({ status: "ok" });
    expect((await report(body.id, "IN_PROGRESS")).status).toBe(409);
    const latest = (await admin("GET", "/" + device.deviceId)).body;
    expect(latest).toMatchObject({ id: body.id, status: result, startedAt: expect.any(Number), finishAt: expect.any(Number) });
    expect(latest.error).toBe(error);
});

test("cancelled and expired tasks cannot run even after a poll", async () => {
    const cancelled = (await queue("SHUTDOWN")).body;
    expect((await admin("DELETE", "/" + cancelled.id)).body.status).toBe("CANCELLED");
    expect((await report(cancelled.id, "IN_PROGRESS")).status).toBe(409);
    const expired = (await queue("RESTART")).body;
    await server.db.update(tasks).set({ createdAt: new Date(0) }).where(eq(tasks.id, expired.id));
    expect((await report(expired.id, "IN_PROGRESS")).status).toBe(409);
    expect(await pending(device)).toEqual({ tasks: [] });
    const history = (await adminRequest(server, cookie, "GET", "/tasks/computer/" + device.deviceId)).body;
    expect(history).toContainEqual(expect.objectContaining({ id: expired.id, status: "ERROR", error: expect.stringContaining("expired") }));
});

test("a missing final report does not reissue the command or block the PC indefinitely", async () => {
    const { body, status } = await queue("RESTART");
    expect(status).toBe(201);
    expect((await report(body.id, "IN_PROGRESS")).status).toBe(200);
    const old = new Date(Date.now() - 6 * 60 * 1000);
    await server.db.update(tasks).set({ startedAt: old }).where(eq(tasks.id, body.id));
    expect((await admin("GET", "/" + device.deviceId)).body).toMatchObject({
        id: body.id, status: "ERROR", error: expect.stringContaining("did not report"),
    });
    expect(await pending(device)).toEqual({ tasks: [] });
    expect((await report(body.id, "IN_PROGRESS")).status).toBe(409);
    expect((await queue("SHUTDOWN")).status).toBe(201);
});
