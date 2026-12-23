import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { computers } from "@/features/computers/server";
import { adminRequest, createTestServer, setupAdmin, TEST_SITE_URL, type TestServer } from "@/server/testing/server";
import { invitations, user } from "./schema";

let server: TestServer;
let admin: string;

const password = "correct-horse-battery";
const member = { email: "worker@fleet.test", name: "Worker", password, role: "user" };
const post = (path: string, body: object, cookie = "") => server.app.request(path, {
    method: "POST",
    headers: { Origin: TEST_SITE_URL, "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
});
const manage = (method: string, path = "", body?: unknown) => adminRequest(server, admin, method, "/users" + path, body);

async function login(email: string) {
    const response = await post("/auth/sign-in/email", { email, password });
    expect(response.status).toBe(200);
    return response.headers.getSetCookie().map((entry) => entry.split(";")[0]).join("; ");
}

beforeEach(async () => {
    server = await createTestServer();
    expect(await (await server.app.request("/access/setup")).json()).toEqual({ available: true });
    admin = await setupAdmin(server);
});

afterEach(async () => {
    await server.close();
});

test("setup closes after the first account and only an administrator can manage users", async () => {
    expect(await (await server.app.request("/access/setup")).json()).toEqual({ available: false });
    expect((await post("/auth/sign-up/email", { ...member, role: "administrator" })).status).toBe(404);
    expect((await adminRequest(server, "", "GET", "/users")).status).toBe(401);
    const directory = (await manage("GET")).body;
    expect(directory.users).toMatchObject([{ role: "administrator" }]);
    const id = directory.users[0].id;
    expect((await manage("PATCH", "/" + id, { role: "user" })).status).toBe(409);
    expect((await manage("DELETE", "/" + id)).status).toBe(409);
    expect((await manage("POST", "", { ...member, role: "superuser" })).status).toBe(400);
    expect((await manage("POST", "", member)).status).toBe(201);
    expect((await manage("POST", "", { ...member, email: member.email.toUpperCase() })).status).toBe(409);
    expect((await manage("POST", "/invitations", member)).status).toBe(409);
    const cookie = await login(member.email);
    expect((await adminRequest(server, cookie, "GET", "/computers/all")).status).toBe(200);
    expect((await post("/auth/update-user", { role: "administrator" }, cookie)).status).toBe(400);
    expect((await post("/auth/update-user", { name: "My profile" }, cookie)).status).toBe(200);
    for (const [method, path] of [
        ["GET", "/users"], ["POST", "/users"], ["POST", "/users/invitations"], ["PATCH", "/users/" + id],
        ["DELETE", "/computers/example"], ["GET", "/computers/example/details"], ["GET", "/software"], ["GET", "/software/installations?key=git"], ["GET", "/enrollment-tokens/all"], ["GET", "/groups/static"],
        ["GET", "/apps/all"], ["GET", "/client-updates/active"], ["POST", "/files"], ["POST", "/tasks"],
        ["DELETE", "/tasks/power/id"], ["POST", "/tasks/power"], ["GET", "/tasks/power/pc"], ["POST", "/tasks/wake"], ["GET", "/tasks/wake/pc"], ["POST", "/tasks/sync"], ["GET", "/tasks/sync/pc"],
    ]) {
        expect((await adminRequest(server, cookie, method, path, method === "GET" ? undefined : member)).status, method + " " + path).toBe(403);
    }
    const result = await manage("GET");
    expect(result.body.users).toHaveLength(2);
    expect(JSON.stringify(result.body)).not.toContain("password");
});

test("only administrators see RustDesk IDs in computer details", async () => {
    await manage("POST", "", member);
    const cookie = await login(member.email);
    const [pc] = await server.db.insert(computers).values({ name: "office", rustdeskId: 1234567890 }).returning();
    const path = "/computers/" + pc.id;
    const detail = await adminRequest(server, cookie, "GET", path);
    expect(detail.body.id).toBe(pc.id);
    expect(detail.body).not.toHaveProperty("rustdeskId");
    expect((await adminRequest(server, admin, "GET", path)).body.rustdeskId).toBe(1234567890);
});

test("changing a role invalidates old sessions and removing a user also revokes their invitations", async () => {
    const { id } = (await manage("POST", "", member)).body;
    const before = await login(member.email);
    expect((await manage("PATCH", "/" + id, { role: "administrator" })).status).toBe(200);
    expect((await adminRequest(server, before, "GET", "/users")).status).toBe(401);
    const after = await login(member.email);
    expect((await adminRequest(server, after, "GET", "/users")).status).toBe(200);
    const invite = await adminRequest(server, after, "POST", "/users/invitations", { email: "second@fleet.test", role: "user" });
    expect(invite.status).toBe(201);
    expect((await manage("DELETE", "/" + id)).status).toBe(200);
    expect((await adminRequest(server, after, "GET", "/users")).status).toBe(401);
    expect((await manage("GET")).body.invitations).toHaveLength(0);
    expect(await server.db.select().from(user)).toHaveLength(1);
});

test("one-time link fixes email and role, keeps tokens out of the directory and works with signup disabled", async () => {
    const invite = await manage("POST", "/invitations", { email: "Worker@Fleet.test", role: "user" });
    expect(invite.status).toBe(201);
    const url = new URL(invite.body.url);
    expect(url.origin + url.pathname).toBe(TEST_SITE_URL + "/sign-in/invite");
    const token = url.hash.slice(1);
    expect((await manage("POST", "/invitations", member)).status).toBe(409);
    expect((await post("/access/preview", { token })).status).toBe(200);
    const pending = (await manage("GET")).body.invitations;
    expect(pending).toEqual([{ id: expect.any(String), email: member.email, role: "user", expiresAt: invite.body.expiresAt }]);
    const [stored] = await server.db.select().from(invitations);
    expect(stored.tokenHash).not.toBe(token);
    const forged = { token, name: "Worker", password, email: "other@fleet.test", role: "administrator" };
    expect((await post("/access/accept", { ...forged, password: "short" })).status).toBe(400);
    expect((await post("/access/accept", forged)).status).toBe(201);
    expect((await post("/access/accept", forged)).status).toBe(410);
    const cookie = await login(member.email);
    expect((await adminRequest(server, cookie, "GET", "/users")).status).toBe(403);
    expect((await manage("GET")).body.invitations).toHaveLength(0);
});

test("a revoked or expired administrator invitation cannot create an account", async () => {
    for (const action of ["revoke", "expire"]) {
        const response = await manage("POST", "/invitations", { email: member.email, role: "administrator" });
        const token = new URL(response.body.url).hash.slice(1);
        const [{ id }] = (await manage("GET")).body.invitations;
        if (action === "expire") {
            await server.db.update(invitations).set({ expiresAt: new Date(0) }).where(eq(invitations.id, id));
        } else {
            expect((await manage("DELETE", "/invitations/" + id)).status).toBe(200);
        }
        expect((await post("/access/preview", { token })).status).toBe(410);
        expect((await post("/access/accept", { ...member, token })).status).toBe(410);
    }
    expect((await manage("GET")).body.users).toHaveLength(1);
});
