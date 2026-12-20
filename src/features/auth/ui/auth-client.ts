import { createAuthClient } from "better-auth/react";

// Dashboard and Better Auth always share an origin.
export const authClient = createAuthClient({ basePath: "/auth" });

// Export commonly used methods for convenience
export const { signIn, signUp, signOut, useSession } = authClient;
