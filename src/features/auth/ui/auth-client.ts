import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Dashboard and Better Auth always share an origin.
export const authClient = createAuthClient({
    basePath: "/auth",
    plugins: [inferAdditionalFields({ user: { role: { type: "string", required: true, input: false } } })],
});

export function useIsAdministrator() {
    return authClient.useSession().data?.user.role === "administrator";
}

export const { signIn, signUp, signOut, useSession } = authClient;
