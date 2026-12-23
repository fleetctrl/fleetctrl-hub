import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { z } from "zod";

const optionsPath = "/passkey/generate-authenticate-options";
const verifyPath = "/passkey/verify-authentication";
const userVerifiedFlag = 0x04;

// The flags byte follows the 32-byte relying party hash. Strict base64url keeps this reading
// identical to the bytes covered by the signature, which the passkey plugin checks afterwards.
const assertionSchema = z.object({
    response: z.object({ response: z.object({ authenticatorData: z.string().regex(/^[A-Za-z0-9_-]+$/) }) }),
});

/**
 * Signing in with a passkey skips the authenticator code, so the passkey itself must prove two factors:
 * possession plus a PIN or biometrics. Better Auth only prefers that verification; this requires it.
 */
export function passkeyUserVerification() {
    return {
        id: "passkey-user-verification",
        hooks: {
            before: [{
                matcher: (ctx) => ctx.path === verifyPath,
                handler: createAuthMiddleware(async (ctx) => {
                    const assertion = assertionSchema.safeParse(ctx.body);
                    const flags = assertion.success
                        ? Buffer.from(assertion.data.response.response.authenticatorData, "base64url")[32] ?? 0
                        : 0;
                    if (!(flags & userVerifiedFlag)) {
                        throw new APIError("UNAUTHORIZED", {
                            message: "Your passkey must verify you with a PIN or biometrics.",
                            code: "USER_VERIFICATION_REQUIRED",
                        });
                    }
                }),
            }],
            after: [{
                matcher: (ctx) => ctx.path === optionsPath,
                handler: createAuthMiddleware(async (ctx) => {
                    const options = ctx.context.returned;
                    if (!options || typeof options !== "object" || !("challenge" in options)) return;
                    return ctx.json({ ...options, userVerification: "required" });
                }),
            }],
        },
    } satisfies BetterAuthPlugin;
}
