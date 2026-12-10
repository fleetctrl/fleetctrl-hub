import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { computers } from "@/features/computers/server";
import { TestDevice } from "@/server/testing/device";
import { adminRequest, createTestServer, signUpAdmin, TEST_API_URL, type TestServer } from "@/server/testing/server";

// What a device sees when the server, not the device, is at fault.

let server: TestServer;
let cookie: string;
let device: TestDevice;

beforeEach(async () => {
    server = await createTestServer();
    cookie = await signUpAdmin(server);
    const token = (await adminRequest(server, cookie, "POST", "/enrollment-tokens", { name: "t", remainingUses: -1 })).body.token;
    device = await TestDevice.create({ request: async (path, init) => server.app.request(path, init) }, TEST_API_URL);
    expect((await device.enroll(token, "pc")).status).toBe(201);
});

afterEach(async () => {
    vi.restoreAllMocks();
    if (!server.pglite.closed) await server.close();
});

describe("database outage", () => {
    beforeEach(async () => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        await server.close();
    });

    test("/health is not ok, so clients wait instead of sending requests", async () => {
        const response = await server.app.request("/health");
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ status: "unavailable" });
    });

    test("devices get a 5xx without internals, never a 401 that makes them drop their tokens", async () => {
        const responses = [
            await device.call("GET", "/tasks"),
            await device.refresh(),
            await device.call("POST", "/token/recover", { auth: false }),
            await device.enroll("some-token", "pc"),
        ];
        for (const response of responses) {
            expect(response.status).toBe(500);
            expect(await response.text()).toBe("Internal Server Error");
        }
    });
});

test("NUL characters in a report do not fail it", async () => {
    const body = { login_user: "jane\0", hardware: {
        cpu_name: "CPU\0\0", cpu_cores: 4, cpu_logical_processors: 8, ram_bytes: 1, system_drive: "C:", system_drive_total_bytes: 2, system_drive_free_bytes: 1,
    } };
    expect((await device.call("PATCH", "/computer/hardware-sync", { body })).status).toBe(200);
    const [computer] = await server.db.select().from(computers);
    expect(computer).toEqual(expect.objectContaining({ loginUser: "jane", hardware: expect.objectContaining({ cpu_name: "CPU" }) }));
});

test("malformed bodies are still rejected as in v2", async () => {
    const request = (path: string, body: string) =>
        server.app.request(path, { method: "POST", body, headers: { "enrollment-token": "x" } });
    expect((await request("/enroll", "{")).status).toBe(400);
    expect(await (await request("/enroll", "null")).json()).toEqual({ error: "Missing required fields" });
    expect((await request("/token/refresh", "{")).status).toBe(401);
});

test("assigning a group twice to a release is explained", async () => {
    const group = (await adminRequest(server, cookie, "POST", "/groups/static", { displayName: "g" })).body;
    const target = { groupId: group.id, groupType: "static", mode: "include" };
    const response = await adminRequest(server, cookie, "POST", "/apps", {
        appInfo: { name: "App", publisher: "P" },
        release: { type: "winget", wingetId: "X.Y", autoUpdate: false, uninstallPreviousVersion: false, allowMultipleVersions: false },
        detection: { detections: [] },
        assignment: { installGroups: [target], uninstallGroups: [target] },
    });
    expect(response).toEqual(expect.objectContaining({ status: 400, body: { error: "Each group can be assigned to a release only once" } }));
});
