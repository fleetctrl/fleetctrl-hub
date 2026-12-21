"use client";

import { hc, type InferResponseType } from "hono/client";
import { call } from "@/lib/api/call";
import { useApiMutation, useApiQuery, usePaginatedApiQuery } from "@/lib/api/hooks";
import type { EnrollmentDecision } from "../contract";
import type { EnrollmentRequestsAdminRoutes, EnrollmentTokensAdminRoutes } from "../server/admin.routes";

const client = hc<EnrollmentTokensAdminRoutes>("/api/admin/enrollment-tokens");

export const enrollmentTokenKeys = {
    all: ["enrollment-tokens"] as const,
};

export type EnrollmentTokenItem = InferResponseType<typeof client.all.$get>[number];

export function useEnrollmentTokens() {
    return useApiQuery([...enrollmentTokenKeys.all, "list"], () => call(client.all.$get()));
}

export function useEnrollmentTokensPaginated(options: { initialNumItems: number }) {
    return usePaginatedApiQuery(
        [...enrollmentTokenKeys.all, "page"],
        ({ cursor, numItems }) => call(client.index.$get({ query: { cursor, numItems: String(numItems) } })),
        options,
    );
}

export function useCreateEnrollmentToken() {
    return useApiMutation((args: { name?: string; remainingUses: number; expiresAt?: number }) =>
        call(client.index.$post({ json: args })));
}

export function useRemoveEnrollmentToken() {
    return useApiMutation(({ id }: { id: string }) => call(client[":id"].$delete({ param: { id } })));
}

// Keep the grant out of the query cache, URLs and persistent browser storage.
const requests = hc<EnrollmentRequestsAdminRoutes>("/api/access/enrollment-requests", {
    init: { credentials: "omit", cache: "no-store", redirect: "error" },
});

export function reviewEnrollment(id: string, grant: string) {
    return call(requests[":id"].$get({ param: { id } }, { headers: { Authorization: `Bearer ${grant}` } }));
}

export function decideEnrollment(id: string, grant: string, json: EnrollmentDecision) {
    return call(requests[":id"].$post({ param: { id }, json }, { headers: { Authorization: `Bearer ${grant}` } }));
}
