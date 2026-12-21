import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "@/server/db/client";
import type { AuthConfig } from "@/server/deps";
import { enrollmentPlugin } from "./enrollment-grant";
import { account, session, user, verification } from "./schema";
import { hasUsers, lockDirectory } from "./service";

type Deps = { db: Database; auth: AuthConfig };

function dashboardAuth(deps: Deps, firstAccount: boolean) {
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
        emailAndPassword: {
            enabled: true,
            disableSignUp: !firstAccount,
            requireEmailVerification: false,
        },
        user: {
            additionalFields: {
                role: { type: "string", required: true, input: false, defaultValue: firstAccount ? "administrator" : "user" },
            },
        },
    });
}

export function createAuth(deps: Deps) {
    return dashboardAuth(deps, false);
}

// Only the first signup can use Better Auth's signup endpoint. Keep user, credential
// and session creation in the same transaction, including across simultaneous requests.
export async function registerFirstAccount(deps: Deps, request: Request) {
    const closed = () => Response.json({ message: "Registration is disabled" }, { status: 400 });
    if (!deps.auth.allowRegistration || await hasUsers(deps.db)) return closed();
    try {
        return await deps.db.transaction(async (tx) => {
            await lockDirectory(tx);
            if (await hasUsers(tx)) return closed();
            const response = await dashboardAuth({ ...deps, db: tx }, true).handler(request);
            if (!response.ok) throw response;
            return response;
        });
    } catch (error) {
        if (error instanceof Response) return error;
        throw error;
    }
}

export type Auth = ReturnType<typeof createAuth>;
