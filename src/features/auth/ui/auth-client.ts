import { passkeyClient } from "@better-auth/passkey/client";
import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Dashboard and Better Auth always share an origin.
export const authClient = createAuthClient({
    basePath: "/auth",
    plugins: [
        inferAdditionalFields({ user: { role: { type: "string", required: true, input: false } } }),
        twoFactorClient(),
        passkeyClient(),
    ],
});

/** Browsers offer WebAuthn only over HTTPS and on localhost. */
export const supportsPasskeys = () => typeof window !== "undefined" && "PublicKeyCredential" in window;

/** The passkey client reports its own errors as `{ code, message }` objects in place of the text. */
export function passkeyErrorMessage(error: { message?: string | { message: string } }) {
    return typeof error.message === "object" ? error.message.message : error.message;
}

export function useIsAdministrator() {
    return authClient.useSession().data?.user.role === "administrator";
}
