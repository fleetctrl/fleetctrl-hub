"use client";

import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import type { automationSchema, actionSchema, startSchema } from "../contract";
import { hc } from "hono/client";
import { call } from "@/lib/api/call";
import { useApiMutation, useApiQuery, usePaginatedApiQuery } from "@/lib/api/hooks";
import type { ClientUpdatesAdminRoutes } from "../server/admin.routes";

const client = hc<ClientUpdatesAdminRoutes>("/api/admin/client-updates");

export const clientUpdateKeys = {
    all: ["client-updates"] as const,
};

export function useClientUpdates() {
    return useApiQuery([...clientUpdateKeys.all, "list"], () => call(client.all.$get()));
}

export function useClientUpdatesPaginated(options: { initialNumItems: number }) {
    return usePaginatedApiQuery(
        [...clientUpdateKeys.all, "page"],
        ({ cursor, numItems }) => call(client.index.$get({ query: { cursor, numItems: String(numItems) } })),
        options,
    );
}

export function useActiveClientUpdate(enabled = true) {
    return useApiQuery([...clientUpdateKeys.all, "active"], () => call(client.active.$get()), { enabled });
}

export function useCreateClientUpdate() {
    return useApiMutation(
        (args: {
            version: string;
            storageId: string;
            hash?: string;
            byte_size?: number;
            file_name?: string;
            mime_type?: string;
            notes?: string;
        }) => call(client.index.$post({ json: args })),
    );
}

export function useActivateClientUpdate() {
    return useApiMutation(({ id }: { id: string }) => call(client[":id"].activate.$post({ param: { id } })));
}

export function useDeactivateClientUpdate() {
    return useApiMutation(({ id }: { id: string }) => call(client[":id"].deactivate.$post({ param: { id } })));
}

export function useRemoveClientUpdate() {
    return useApiMutation(({ id }: { id: string }) => call(client[":id"].$delete({ param: { id } })));
}

export function useRollout() {
    const progress = useQuery({
        queryKey: [...clientUpdateKeys.all, "progress"],
        queryFn: () => call(client.progress.$get()),
        refetchInterval: 15000,
    });
    const github = useQuery({
        queryKey: [...clientUpdateKeys.all, "github"],
        queryFn: () => call(client.github.$get()),
        enabled: false,
        retry: false,
    });
    const download = useApiMutation((tag: string) => call(client.github.$post({ json: { tag } })));
    const start = useApiMutation((json: z.infer<typeof startSchema>) => call(client.rollout.$post({ json })));
    const control = useApiMutation((json: z.infer<typeof actionSchema>) => call(client.control.$post({ json })));
    const policy = useApiQuery([...clientUpdateKeys.all, "automation"], () => call(client.automation.$get()));
    const configure = useApiMutation((json: z.infer<typeof automationSchema>) =>
        call(client.automation.$post({ json })),
    );
    return { policy, configure, progress, github, download, start, control };
}

export type RolloutApi = ReturnType<typeof useRollout>;
export type Progress = NonNullable<RolloutApi["progress"]["data"]>;
