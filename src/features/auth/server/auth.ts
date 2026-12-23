import { passkey as passkeyPlugin } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { twoFactor as twoFactorPlugin } from "better-auth/plugins/two-factor";
import type { Database } from "@/server/db/client";
import type { AuthConfig } from "@/server/deps";
import { enrollmentPlugin } from "./enrollment-grant";
import { passkeyUserVerification } from "./passkey-user-verification";
import { account, passkey, session, twoFactor, user, verification } from "./schema";

const productName = "FleetCtrl Hub";

type Deps = { db: Database; auth: AuthConfig };

export function createAuth(deps: Deps) {
    return betterAuth({
        secret: deps.auth.secret,
        baseURL: deps.auth.siteUrl,
        basePath: "/auth",
        plugins: [
            enrollmentPlugin(deps.auth),
            twoFactorPlugin({ issuer: productName }),
            passkeyPlugin({
                rpName: productName,
                rpID: new URL(deps.auth.siteUrl).hostname,
                origin: new URL(deps.auth.siteUrl).origin,
                authenticatorSelection: { residentKey: "required", userVerification: "required" },
            }),
            passkeyUserVerification(),
        ],
        trustedOrigins: deps.auth.trustedOrigins,
        database: drizzleAdapter(deps.db, {
            provider: "pg",
            schema: { user, session, account, verification, twoFactor, passkey },
        }),
        // Hub sends no email, so one-time codes by message are unavailable.
        disabledPaths: ["/sign-up/email", "/two-factor/send-otp", "/two-factor/verify-otp"],
        emailAndPassword: {
            enabled: true,
            disableSignUp: true,
            requireEmailVerification: false,
        },
        user: {
            additionalFields: {
                role: { type: "string", required: true, input: false, defaultValue: "user" },
            },
        },
    });
}

export type Auth = ReturnType<typeof createAuth>;
