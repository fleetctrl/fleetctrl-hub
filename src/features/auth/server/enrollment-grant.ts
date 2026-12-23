import { hkdfSync } from "node:crypto";
import { createOTP } from "@better-auth/utils/otp";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { symmetricDecrypt } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { AppDeps, AuthConfig } from "@/server/deps";
import type { SessionEnv } from "./require-session";
import { user } from "./schema";

const audience = "fleetctrl:enrollment-approval";
const verifyPath = "/enrollment/verify";

function grantKey(auth: AuthConfig) {
    return new Uint8Array(hkdfSync("sha256", auth.secret, auth.siteUrl, audience, 32));
}

// Verify credentials inside Better Auth's rate-limited handler, without creating
// a session or issuing a cookie. The grant only authorizes one request ID.
// Accounts with two-factor authentication must also send a code from their authenticator app.
export function enrollmentPlugin(auth: AuthConfig) {
    return {
        id: "enrollment-approval",
        rateLimit: [{ pathMatcher: (path: string) => path === verifyPath, window: 10, max: 3 }],
        endpoints: {
            verifyEnrollment: createAuthEndpoint(verifyPath, {
                method: "POST",
                body: z.object({
                    id: z.uuidv4(),
                    email: z.email().toLowerCase(),
                    password: z.string().min(1).max(128),
                    code: z.string().max(16).optional(),
                }),
            }, async (ctx) => {
                ctx.setHeader("Cache-Control", "no-store");
                if (ctx.headers?.get("Origin") !== new URL(auth.siteUrl).origin) {
                    throw new APIError("FORBIDDEN", { message: "Invalid origin." });
                }
                const { id, email, password, code } = ctx.body;
                const entry = await ctx.context.internalAdapter.findUserByEmail(email, { includeAccounts: true });
                const hash = entry?.accounts.find((account) => account.providerId === "credential")?.password;
                if (!hash) await ctx.context.password.hash(password);
                if (!entry || !hash || !await ctx.context.password.verify({ hash, password })
                    || !("role" in entry.user) || entry.user.role !== "administrator") {
                    throw new APIError("UNAUTHORIZED", { message: "Invalid administrator credentials." });
                }
                if ("twoFactorEnabled" in entry.user && entry.user.twoFactorEnabled) {
                    if (!code) return ctx.json({ twoFactorRequired: true as const });
                    const factor = await ctx.context.adapter.findOne<{ secret: string }>({
                        model: "twoFactor",
                        where: [{ field: "userId", value: entry.user.id }],
                    });
                    const secret = factor && await symmetricDecrypt({ key: ctx.context.secretConfig, data: factor.secret });
                    if (!secret || !await createOTP(secret).verify(code)) {
                        throw new APIError("UNAUTHORIZED", { message: "Invalid authentication code.", code: "INVALID_CODE" });
                    }
                }
                const grant = await new SignJWT({ requestId: id })
                    .setProtectedHeader({ alg: "HS256" })
                    .setSubject(entry.user.id)
                    .setAudience(audience)
                    .setExpirationTime("10m")
                    .sign(grantKey(auth));
                return ctx.json({ grant });
            }),
        },
    };
}

export function requireEnrollmentGrant({ db, auth }: AppDeps) {
    const key = grantKey(auth);
    return createMiddleware<SessionEnv>(async (c, next) => {
        c.header("Cache-Control", "no-store");
        const grant = c.req.header("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
        const verified = grant && await jwtVerify(grant, key, {
            audience, algorithms: ["HS256"], requiredClaims: ["exp", "sub"],
        }).catch(() => null);
        if (!verified || !verified.payload.sub || verified.payload.requestId !== c.req.param("id")) {
            return c.json({ error: "Verify your administrator credentials again." }, 401);
        }
        const [actor] = await db.select({ role: user.role }).from(user).where(eq(user.id, verified.payload.sub));
        if (actor?.role !== "administrator") return c.json({ error: "Administrator access required." }, 403);
        c.set("userId", verified.payload.sub);
        c.set("role", actor.role);
        await next();
    });
}
