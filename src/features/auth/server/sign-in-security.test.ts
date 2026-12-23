import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { TestPasskey } from "@/server/testing/passkey";
import { adminRequest, createTestServer, setupAdmin, TEST_SITE_URL, type TestServer } from "@/server/testing/server";
import { passkey, session, twoFactor, user } from "./schema";

const password = "correct-horse-battery";
const email = "admin@fleet.test";
let server: TestServer;
let admin: string;

beforeEach(async () => {
    server = await createTestServer();
    admin = await setupAdmin(server, email);
});

afterEach(async () => {
    await server.close();
});

/** Cookies left in a browser after the response, starting from an empty jar. */
const cookieOf = (response: Response) => {
    const jar = new Map<string, string>();
    for (const entry of response.headers.getSetCookie()) {
        const [pair, ...attributes] = entry.split(";");
        const name = pair.slice(0, pair.indexOf("="));
        if (attributes.some((attribute) => attribute.trim().toLowerCase() === "max-age=0")) jar.delete(name);
        else jar.set(name, pair);
    }
    return [...jar.values()].join("; ");
};

const request = (method: string, path: string, body?: object, cookie = "") => server.app.request(`/auth${path}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: TEST_SITE_URL, Cookie: cookie },
    body: body && JSON.stringify(body),
});
const post = (path: string, body: object, cookie?: string) => request("POST", path, body, cookie);
const signIn = (address = email) => post("/sign-in/email", { email: address, password });
const isSignedIn = async (cookie: string) => (await adminRequest(server, cookie, "GET", "/computers/all")).status === 200;
const wrongCode = (code: string) => (code[0] === "0" ? "1" : "0") + code.slice(1);

async function enableTwoFactor(cookie: string) {
    const response = await post("/two-factor/enable", { password }, cookie);
    expect(response.status).toBe(200);
    const { totpURI, backupCodes } = await response.json();
    const uri = new URL(totpURI);
    expect(uri.searchParams.get("issuer")).toBe("FleetCtrl Hub");
    const otp = createOTP(new TextDecoder().decode(base32.decode(uri.searchParams.get("secret")!)));
    const confirmed = await post("/two-factor/verify-totp", { code: await otp.totp() }, cookie);
    expect(confirmed.status).toBe(200);
    return { otp, backupCodes: backupCodes as string[], cookie: cookieOf(confirmed) };
}

async function addPasskey(cookie: string) {
    const authenticator = new TestPasskey(TEST_SITE_URL);
    const options = await request("GET", "/passkey/generate-register-options", undefined, cookie);
    expect(options.status).toBe(200);
    const { challenge, rp, authenticatorSelection } = await options.json();
    expect(rp).toEqual({ name: "FleetCtrl Hub", id: "fleet.test" });
    expect(authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required" });
    const response = await post("/passkey/verify-registration", {
        response: authenticator.register(challenge), name: "Laptop",
    }, cookie + "; " + cookieOf(options));
    expect(response.status).toBe(200);
    return authenticator;
}

async function signInWithPasskey(authenticator: TestPasskey, userVerified = true) {
    const options = await request("GET", "/passkey/generate-authenticate-options");
    const { challenge, userVerification } = await options.json();
    expect(userVerification).toBe("required");
    return post("/passkey/verify-authentication", {
        response: authenticator.authenticate(challenge, { userVerified }),
    }, cookieOf(options));
}

describe("two-factor authentication", () => {
    test("the password alone no longer signs in once a code has been confirmed", async () => {
        expect((await post("/two-factor/enable", { password: "wrong-password" }, admin)).status).toBe(400);
        // Setup that was never confirmed must not lock the user out.
        expect((await post("/two-factor/enable", { password }, admin)).status).toBe(200);
        expect(await isSignedIn(cookieOf(await signIn()))).toBe(true);

        const { otp, cookie } = await enableTwoFactor(admin);
        expect(await isSignedIn(cookie)).toBe(true);
        const sessions = (await server.db.select().from(session)).length;

        const first = await signIn();
        expect(await first.json()).toEqual({ twoFactorRedirect: true });
        const pending = cookieOf(first);
        expect(await isSignedIn(pending)).toBe(false);
        expect(await server.db.select().from(session)).toHaveLength(sessions);

        const code = await otp.totp();
        expect((await post("/two-factor/verify-totp", { code })).status).toBe(401);
        expect((await post("/two-factor/verify-totp", { code: wrongCode(code) }, pending)).status).toBe(401);
        const verified = await post("/two-factor/verify-totp", { code }, pending);
        expect(verified.status).toBe(200);
        expect(await isSignedIn(cookieOf(verified))).toBe(true);
        expect((await post("/two-factor/verify-totp", { code }, pending)).status).toBe(401);
    });

    test("a backup code works once, and disabling needs the password", async () => {
        const { backupCodes, cookie } = await enableTwoFactor(admin);
        const [code] = backupCodes;
        const [stored] = await server.db.select().from(twoFactor);
        expect(stored.backupCodes).not.toContain(code);
        const verified = await post("/two-factor/verify-backup-code", { code }, cookieOf(await signIn()));
        expect(verified.status).toBe(200);
        expect(await isSignedIn(cookieOf(verified))).toBe(true);
        expect((await post("/two-factor/verify-backup-code", { code }, cookieOf(await signIn()))).status).toBe(401);

        expect((await post("/two-factor/disable", { password: "wrong-password" }, cookie)).status).toBe(400);
        expect((await post("/two-factor/disable", { password }, cookie)).status).toBe(200);
        expect(await isSignedIn(cookieOf(await signIn()))).toBe(true);
        expect((await post("/two-factor/send-otp", {}, cookie)).status).toBe(404);
    });

    test("approving an enrollment also needs the code", async () => {
        const { otp } = await enableTwoFactor(admin);
        const body = { id: crypto.randomUUID(), email, password };
        const verify = (extra: object) => post("/enrollment/verify", { ...body, ...extra });
        const code = await otp.totp();
        const challenged = await verify({});
        expect(challenged.status).toBe(200);
        expect(await challenged.json()).toEqual({ twoFactorRequired: true });
        const wrongPassword = await verify({ password: "wrong-password", code });
        expect(wrongPassword.status).toBe(401);
        expect(await wrongPassword.json()).not.toMatchObject({ code: "INVALID_CODE" });
        const rejected = await verify({ code: wrongCode(code) });
        expect(rejected.status).toBe(401);
        expect(await rejected.json()).toMatchObject({ code: "INVALID_CODE" });
        const accepted = await verify({ code });
        expect(await accepted.json()).toEqual({ grant: expect.any(String) });
        expect(accepted.headers.has("Set-Cookie")).toBe(false);
    });
});

describe("passkeys", () => {
    test("a verified passkey signs in without a password or code", async () => {
        const authenticator = await addPasskey(admin);
        await enableTwoFactor(admin);
        const response = await signInWithPasskey(authenticator);
        expect(response.status).toBe(200);
        expect(await isSignedIn(cookieOf(response))).toBe(true);
        expect(await server.db.select().from(passkey)).toMatchObject([{ name: "Laptop", counter: 2 }]);
        expect((await signInWithPasskey(new TestPasskey(TEST_SITE_URL))).status).toBe(401);
    });

    test("a passkey that did not verify its user is rejected", async () => {
        const authenticator = await addPasskey(admin);
        const response = await signInWithPasskey(authenticator, false);
        expect(response.status).toBe(401);
        expect(await response.json()).toMatchObject({ code: "USER_VERIFICATION_REQUIRED" });

        // Claiming verification without the authenticator's signature does not help either.
        const options = await request("GET", "/passkey/generate-authenticate-options");
        const assertion = authenticator.authenticate((await options.json()).challenge, { userVerified: false });
        const forged = Buffer.from(String(assertion.response.authenticatorData), "base64url");
        forged[32] |= 0x04;
        assertion.response.authenticatorData = forged.toString("base64url");
        expect((await post("/passkey/verify-authentication", { response: assertion }, cookieOf(options))).status).toBe(400);
    });

    test("registration needs a session and only the owner can delete a passkey", async () => {
        expect((await request("GET", "/passkey/generate-register-options")).status).toBe(401);
        const authenticator = await addPasskey(admin);
        const [{ id }] = await server.db.select().from(passkey);
        const member = { email: "worker@fleet.test", name: "Worker", password, role: "user" };
        await adminRequest(server, admin, "POST", "/users", member);
        const other = cookieOf(await signIn(member.email));
        expect((await post("/passkey/delete-passkey", { id }, other)).status).toBe(401);
        expect((await post("/passkey/delete-passkey", { id }, admin)).status).toBe(200);
        expect((await signInWithPasskey(authenticator)).status).toBe(401);
    });
});

test("an administrator can reset another user's sign-in security", async () => {
    const member = { email: "worker@fleet.test", name: "Worker", password, role: "user" };
    const { id } = (await adminRequest(server, admin, "POST", "/users", member)).body;
    const authenticator = await addPasskey(cookieOf(await signIn(member.email)));
    const { cookie } = await enableTwoFactor(cookieOf(await signIn(member.email)));
    const directory = (await adminRequest(server, admin, "GET", "/users")).body.users;
    expect(directory).toMatchObject([
        { email, twoFactorEnabled: false, passkeys: 0 },
        { email: member.email, twoFactorEnabled: true, passkeys: 1 },
    ]);

    const path = `/users/${id}/sign-in-security`;
    expect((await adminRequest(server, cookie, "DELETE", path)).status).toBe(403);
    expect((await adminRequest(server, admin, "DELETE", `/users/${directory[0].id}/sign-in-security`)).status).toBe(409);
    expect((await adminRequest(server, admin, "DELETE", "/users/missing/sign-in-security")).status).toBe(404);
    expect((await adminRequest(server, admin, "DELETE", path)).status).toBe(200);
    expect(await isSignedIn(cookie)).toBe(false);
    expect((await signInWithPasskey(authenticator)).status).toBe(401);
    expect(await isSignedIn(cookieOf(await signIn(member.email)))).toBe(true);
    expect(await server.db.select().from(twoFactor)).toHaveLength(0);
    expect(await server.db.select().from(user)).toHaveLength(2);
});
