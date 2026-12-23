import { hashPassword } from "better-auth/crypto";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createTestServer, setupAdmin, TEST_SITE_URL, type TestServer } from "@/server/testing/server";
import { account, user } from "./schema";

let server: TestServer;

beforeEach(async () => {
    server = await createTestServer();
});

afterEach(async () => {
    await server.close();
});

const post = (path: string, body: object, cookie?: string) =>
    server.app.request(`/auth${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: TEST_SITE_URL, ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify(body),
    });

const cookieOf = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

const isSignedIn = async (cookie: string) =>
    (await server.app.request("/admin/computers/all", { headers: { Cookie: cookie } })).status === 200;

describe("dashboard authentication", () => {
    test("setup, sign-out, sign-in and password change", async () => {
        const cookie = await setupAdmin(server, "jane@fleet.test");
        expect(await isSignedIn(cookie)).toBe(true);

        expect((await post("/sign-out", {}, cookie)).status).toBe(200);
        expect(await isSignedIn(cookie)).toBe(false);

        const signIn = await post("/sign-in/email", { email: "jane@fleet.test", password: "correct-horse-battery" });
        expect(signIn.status).toBe(200);
        const session = cookieOf(signIn);
        expect(await isSignedIn(session)).toBe(true);

        const change = await post("/change-password", { currentPassword: "correct-horse-battery", newPassword: "another-long-password" }, session);
        expect(change.status).toBe(200);
        expect((await post("/sign-in/email", { email: "jane@fleet.test", password: "correct-horse-battery" })).status).toBe(401);
        expect((await post("/sign-in/email", { email: "jane@fleet.test", password: "another-long-password" })).status).toBe(200);
    });

    test("public signup is unavailable even before setup", async () => {
        const response = await post("/sign-up/email", {
            email: "x@fleet.test", password: "correct-horse-battery", name: "X",
        });
        expect(response.status).toBe(404);
        expect(await server.db.select().from(user)).toHaveLength(0);
    });

    test("setup validates the request and always assigns the administrator role", async () => {
        const input = { email: "First@fleet.test", name: " First ", password: "correct-horse-battery", role: "user" };
        const setup = (body: object, origin = TEST_SITE_URL) => server.app.request("/access/setup", {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: origin },
            body: JSON.stringify(body),
        });
        expect((await setup(input, "https://other.test")).status).toBe(403);
        expect((await setup({ ...input, name: " " })).status).toBe(400);
        expect((await setup({ ...input, password: "short" })).status).toBe(400);
        expect((await setup({ ...input, email: "invalid" })).status).toBe(400);
        const created = await setup(input);
        expect(created.status).toBe(201);
        expect(await created.json()).toEqual({ id: expect.any(String) });
        expect((await setup({ ...input, email: "next@fleet.test" })).status).toBe(409);
        expect(await server.db.select().from(user)).toMatchObject([
            { name: "First", email: "first@fleet.test", role: "administrator" },
        ]);
    });

    test("existing credentials with non-UUID IDs still sign in", async () => {
        const now = new Date();
        await server.db.insert(user).values({ id: "jd70by5svbyw1r7ntz54szcres8cj517", name: "admin3", email: "admin3@fleet.test", createdAt: now, updatedAt: now });
        await server.db.insert(account).values({
            id: "j572menm8xwq11xvxyvrbe79gh8ckmqp",
            accountId: "jd70by5svbyw1r7ntz54szcres8cj517",
            providerId: "credential",
            userId: "jd70by5svbyw1r7ntz54szcres8cj517",
            password: await hashPassword("imported-password-123"),
            createdAt: now,
            updatedAt: now,
        });
        expect(await (await server.app.request("/access/setup")).json()).toEqual({ available: false });
        const response = await post("/sign-in/email", { email: "admin3@fleet.test", password: "imported-password-123" });
        expect(response.status).toBe(200);
        expect((await response.json()).user.id).toBe("jd70by5svbyw1r7ntz54szcres8cj517");
    });
});
