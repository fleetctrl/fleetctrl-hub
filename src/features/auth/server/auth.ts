import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "@/server/db/client";
import type { AuthConfig } from "@/server/deps";
import { enrollmentPlugin } from "./enrollment-grant";
import { account, session, user, verification } from "./schema";

type Deps = { db: Database; auth: AuthConfig };

export function createAuth(deps: Deps) {
    return betterAuth({
        secret: deps.auth.secret,
        baseURL: deps.auth.siteUrl,
        basePath: "/auth",
        plugins: [enrollmentPlugin(deps.auth)],
        trustedOrigins: deps.auth.trustedOrigins,
        database: drizzleAdapter(deps.db, {
            provider: "pg",
            schema: { user, session, account, verification },
        }),
        disabledPaths: ["/sign-up/email"],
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
