import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { session, user } from "@/features/auth/server/schema";
import { computers } from "@/features/computers/server";
import { enrollmentRequests, enrollmentTokens, refreshTokens } from "@/features/device-auth/server/schema";
import { TestDevice } from "@/server/testing/device";
import { adminRequest, createTestServer, signUpAdmin, TEST_API_URL, TEST_SITE_URL, type TestServer } from "@/server/testing/server";

let server: TestServer;
let device: TestDevice;
let cookie: string;
const startPath = "/enroll/requests";

beforeEach(async () => {
    server = await createTestServer();
    device = await TestDevice.create(server.app, TEST_API_URL);
    cookie = await signUpAdmin(server);
});

afterEach(async () => {
    await server.close();
});

async function start() {
    const response = await device.call("POST", startPath, { body: { name: "  Front-Desk " } });
    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body).toEqual({
        request_id: expect.any(String),
        verification_uri: TEST_SITE_URL + "/sign-in/enroll/" + body.request_id,
        user_code: expect.stringMatching(/^[A-Z]{4}-[A-Z]{4}$/),
        expires_at: expect.any(Number),
        interval: 5,
    });
    const adminPath = "/enrollment-requests/" + body.request_id;
    const pollPath = startPath + "/" + body.request_id;
    const approve = { decision: "approve", code: body.user_code.toLowerCase().replace("-", "") };
    return { id: body.request_id, adminPath, pollPath, approve, expiresAt: body.expires_at };
}

test("browser approval registers only the device that started the request and opens one session", async () => {
    const { adminPath, pollPath, approve, expiresAt } = await start();
    expect((await adminRequest(server, cookie, "GET", adminPath)).body)
        .toEqual({ name: "Front-Desk", status: "pending", expiresAt });
    expect((await device.call("POST", pollPath)).status).toBe(202);
    expect((await adminRequest(server, cookie, "POST", adminPath, approve)).body).toEqual({ status: "approved" });
    expect((await adminRequest(server, cookie, "POST", adminPath, { decision: "deny" })).status).toBe(409);

    const other = await TestDevice.create(server.app, TEST_API_URL);
    expect((await other.call("POST", pollPath)).status).toBe(410);
    expect(await server.db.select().from(computers)).toHaveLength(0);

    const proof = await device.proof("POST", pollPath);
    const response = await device.call("POST", pollPath, { dpop: proof });
    expect(response.status).toBe(201);
    const enrollment = await response.json();
    expect(enrollment).toEqual({
        tokens: { access_token: expect.any(String), refresh_token: expect.any(String), expires_in: 900 },
        device_id: expect.any(String),
    });
    expect((await device.call("POST", pollPath, { dpop: proof })).status).toBe(401);
    const retry = await device.call("POST", pollPath);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ status: "completed", device_id: enrollment.device_id });
    expect(await server.db.select().from(refreshTokens)).toHaveLength(1);
    expect(await server.db.select().from(enrollmentTokens)).toHaveLength(0);
    expect(await server.db.select().from(computers)).toMatchObject([{ id: enrollment.device_id, name: "Front-Desk", jkt: device.jkt }]);
    device.accessToken = enrollment.tokens.access_token;
    expect((await device.call("GET", "/tasks")).status).toBe(200);
    expect((await device.call("POST", "/token/recover", { auth: false })).status).toBe(200);
    expect((await device.call("POST", startPath, { body: { name: "again" } })).status).toBe(400);
});

test("valid proofs, an administrator session and same-origin approval are required", async () => {
    const body = JSON.stringify({ name: "pc" });
    const headers = { "Content-Type": "application/json" };
    expect((await server.app.request(startPath, { method: "POST", headers, body })).status).toBe(401);
    expect((await device.call("POST", startPath, { body: { name: " " } })).status).toBe(400);
    const { adminPath, pollPath, approve } = await start();
    expect((await server.app.request(pollPath, { method: "POST" })).status).toBe(401);
    expect((await adminRequest(server, "", "GET", adminPath)).status).toBe(401);
    expect((await adminRequest(server, "", "POST", adminPath, approve)).status).toBe(401);
    const crossOrigin = await server.app.request("/admin" + adminPath, {
        method: "POST", headers: { ...headers, Cookie: cookie, Origin: "https://other.test" }, body: JSON.stringify(approve),
    });
    expect(crossOrigin.status).toBe(403);
    await server.db.update(user).set({ role: "user" }).where(eq(user.email, "admin@fleet.test"));
    expect((await adminRequest(server, cookie, "POST", adminPath, approve)).status).toBe(403);
    expect((await adminRequest(server, cookie, "POST", "/enrollment-tokens", { remainingUses: 1 })).status).toBe(403);
    expect((await device.call("POST", pollPath)).status).toBe(202);
    await server.db.update(user).set({ role: "administrator" }).where(eq(user.email, "admin@fleet.test"));
    expect((await adminRequest(server, cookie, "POST", adminPath, approve)).status).toBe(200);
});

test("denial and five incorrect codes permanently close a request", async () => {
    const denied = await start();
    expect((await adminRequest(server, cookie, "POST", denied.adminPath, { decision: "deny" })).body).toEqual({ status: "denied" });
    expect((await device.call("POST", denied.pollPath)).status).toBe(403);
    const { adminPath, pollPath, approve } = await start();
    for (let i = 1; i <= 5; i++) {
        const response = await adminRequest(server, cookie, "POST", adminPath, { ...approve, code: "AAAAAAAA" });
        expect(response.status).toBe(i < 5 ? 400 : 403);
    }
    expect((await adminRequest(server, cookie, "POST", adminPath, approve)).status).toBe(409);
    expect((await device.call("POST", pollPath)).status).toBe(403);
    expect(await server.db.select().from(computers)).toHaveLength(0);
});

test("expiry applies to both pending and approved requests before cleanup", async () => {
    const pending = await start();
    const approved = await start();
    expect((await adminRequest(server, cookie, "POST", approved.adminPath, approved.approve)).status).toBe(200);
    await server.db.update(enrollmentRequests).set({ expiresAt: new Date(0) });
    expect((await adminRequest(server, cookie, "POST", pending.adminPath, pending.approve)).status).toBe(410);
    expect((await device.call("POST", approved.pollPath)).status).toBe(410);
    await server.jobs.find((job) => job.name === "enrollment-request-cleanup")!.run(server.db);
    expect(await server.db.select().from(enrollmentRequests)).toHaveLength(0);
    expect(await server.db.select().from(computers)).toHaveLength(0);
});

function verify(id: string, password = "correct-horse-battery", origin = TEST_SITE_URL) {
    return server.app.request("/auth/enrollment/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ id, email: "Admin@fleet.test", password }),
    });
}

function review(path: string, grant: string, body?: object, origin = TEST_SITE_URL) {
    return server.app.request("/access" + path, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + grant, "Content-Type": "application/json", Origin: origin },
        body: body && JSON.stringify(body),
    });
}

test("enrollment verifies an administrator without creating or replacing a dashboard session", async () => {
    const { id, adminPath, approve, pollPath } = await start();
    const before = await server.db.select().from(session);
    const response = await verify(id);
    expect(response.status).toBe(200);
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const { grant } = await response.json();
    expect(grant).toEqual(expect.any(String));

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
        vi.setSystemTime(Date.now() + 10 * 60 * 1000);
        expect((await review(adminPath, grant)).status).toBe(401);
    } finally {
        vi.useRealTimers();
    }
    const preview = await review(adminPath, grant);
    expect(preview.headers.has("Set-Cookie")).toBe(false);
    expect(await preview.json()).toMatchObject({ name: "Front-Desk", status: "pending" });
    expect((await server.app.request("/admin/users", { headers: { Authorization: "Bearer " + grant } })).status).toBe(401);
    expect((await review((await start()).adminPath, grant, approve)).status).toBe(401);
    expect((await review(adminPath, grant, approve, "https://other.test")).status).toBe(403);
    expect((await review(adminPath, grant, { ...approve, code: "AAAAAAAA" })).status).toBe(400);
    const accepted = await review(adminPath, grant, approve);
    expect(accepted.headers.has("Set-Cookie")).toBe(false);
    expect(await accepted.json()).toEqual({ status: "approved" });
    expect((await review(adminPath, grant, { decision: "deny" })).status).toBe(409);
    expect((await device.call("POST", pollPath)).status).toBe(201);
    expect(await server.db.select().from(session)).toEqual(before);
    expect((await adminRequest(server, cookie, "GET", "/users")).status).toBe(200);
});

test("enrollment ignores session cookies, rejects bad credentials and rechecks the role before a decision", async () => {
    const { id, adminPath, pollPath } = await start();
    const path = "/access" + adminPath;
    expect((await server.app.request(path, { headers: { Cookie: cookie } })).status).toBe(401);
    expect((await verify(id, "wrong-password")).status).toBe(401);
    expect((await verify(id, undefined, "https://other.test")).status).toBe(403);
    const { grant } = await (await verify(id)).json();
    expect((await review(adminPath, grant + "invalid")).status).toBe(401);
    await server.db.update(user).set({ role: "user" });
    expect((await verify(id)).status).toBe(401);
    expect((await review(adminPath, grant, { decision: "deny" })).status).toBe(403);
    expect((await device.call("POST", pollPath)).status).toBe(202);
    await server.db.update(user).set({ role: "administrator" });
    await server.db.delete(session);
    const response = await verify(id);
    expect(await (await review(adminPath, (await response.json()).grant, { decision: "deny" })).json()).toEqual({ status: "denied" });
    expect((await device.call("POST", pollPath)).status).toBe(403);
    expect(await server.db.select().from(session)).toEqual([]);
});
