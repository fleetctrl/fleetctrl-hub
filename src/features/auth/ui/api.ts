"use client";

import { useQuery } from "@tanstack/react-query";
import { hc, type InferResponseType } from "hono/client";
import { call } from "@/lib/api/call";
import { useApiMutation } from "@/lib/api/hooks";
import type { Role } from "../contract";
import type { AccessPublicRoutes, UsersAdminRoutes } from "../server/admin.routes";

const users = hc<UsersAdminRoutes>("/api/admin/users");
const access = hc<AccessPublicRoutes>("/api/access");

export type Directory = InferResponseType<typeof users.index.$get>;

export function useDirectory() {
    return useQuery({
        queryKey: ["users"],
        queryFn: () => call(users.index.$get()),
        staleTime: 0,
    });
}

export function useUserActions() {
    const create = useApiMutation((json: { email: string; name: string; password: string; role: Role }) =>
        call(users.index.$post({ json })));
    const invite = useApiMutation((json: { email: string; role: Role }) => call(users.invitations.$post({ json })));
    const changeRole = useApiMutation((id: string, role: Role) => call(users[":id"].$patch({ param: { id }, json: { role } })));
    const remove = useApiMutation((id: string) => call(users[":id"].$delete({ param: { id } })));
    const revoke = useApiMutation((id: string) => call(users.invitations[":id"].$delete({ param: { id } })));
    const resetSecurity = useApiMutation((id: string) =>
        call(users[":id"]["sign-in-security"].$delete({ param: { id } })));
    return { create, invite, changeRole, remove, revoke, resetSecurity };
}

export function useSetupStatus() {
    return useQuery({
        queryKey: ["setup"],
        queryFn: () => call(access.setup.$get()),
        gcTime: 0,
        refetchOnWindowFocus: false,
    });
}

export const setupAdministrator = (json: { name: string; email: string; password: string }) =>
    call(access.setup.$post({ json }));

export const previewInvitation = (token: string) => call(access.preview.$post({ json: { token } }));
export const acceptInvitation = (json: { token: string; name: string; password: string }) =>
    call(access.accept.$post({ json }));

/** Returns `twoFactorRequired` when the password is right but the account also needs an authenticator code. */
export async function verifyEnrollment(
    id: string,
    credentials: { email: string; password: string; code?: string },
): Promise<{ grant: string } | { twoFactorRequired: true }> {
    const response = await fetch("/auth/enrollment/verify", {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...credentials }),
    });
    if (response.status === 429) throw new Error("Too many attempts. Wait a moment and try again.");
    if (response.status === 401) {
        throw new Error(credentials.code
            ? "Check the code from your authenticator app."
            : "Check your administrator email and password.");
    }
    if (!response.ok) throw new Error("Unable to verify this enrollment request.");
    return response.json();
}
