"use client";

import { hc, type InferResponseType } from "hono/client";
import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { call } from "@/lib/api/call";
import { useApiMutation, useApiQuery } from "@/lib/api/hooks";
import type { ComputersAdminRoutes, SoftwareAdminRoutes } from "../server/admin.routes";

export const computersApiBase = "/api/admin/computers";
const client = hc<ComputersAdminRoutes>(computersApiBase);
const software = hc<SoftwareAdminRoutes>("/api/admin/software");

export const computerKeys = {
    all: ["computers"] as const,
    list: ["computers", "list"] as const,
};

export type ComputerListItem = InferResponseType<typeof client.all.$get>[number];
export type ComputerDetail = NonNullable<InferResponseType<(typeof client)[":id"]["$get"]>>;

/** Every computer (dashboard). */
export function useComputers() {
    return useApiQuery(computerKeys.list, () => call(client.all.$get()));
}

/** `null` when the computer does not exist. */
export function useComputer(id: string) {
    return useApiQuery([...computerKeys.all, "detail", id], () => call(client[":id"].$get({ param: { id } })));
}

export type ComputerDetails = NonNullable<InferResponseType<(typeof client)[":id"]["details"]["$get"]>>;

/** Extended inventory for administrators. `null` until a client reports it. */
export function useComputerDetails(id: string) {
    return useQuery({
        queryKey: [...computerKeys.all, "details", id],
        queryFn: () => call(client[":id"].details.$get({ param: { id } })),
    });
}

export type SoftwareItem = InferResponseType<typeof software.index.$get>[number];

/** Applications installed across the fleet, for administrators. */
export function useSoftware() {
    return useQuery({ queryKey: [...computerKeys.all, "software"], queryFn: () => call(software.index.$get()) });
}

/** Returns the previous application's installations as a placeholder while the next ones load. */
export function useSoftwareInstallations(key: string | null) {
    return useQuery({
        queryKey: [...computerKeys.all, "software", key],
        queryFn: key === null ? skipToken : () => call(software.installations.$get({ query: { key } })),
        placeholderData: keepPreviousData,
    });
}

export function useRemoveComputer() {
    return useApiMutation(({ id }: { id: string }) => call(client[":id"].$delete({ param: { id } })));
}
