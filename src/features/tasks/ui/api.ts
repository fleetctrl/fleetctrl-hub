"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hc } from "hono/client";
import { useEffect } from "react";
import { computerKeys } from "@/features/computers/ui";
import { call } from "@/lib/api/call";
import { isActiveTask, type PowerTask } from "../contract";
import type { TasksAdminRoutes } from "../server/admin.routes";

const client = hc<TasksAdminRoutes>("/api/admin/tasks");

const ACTIVE_REFETCH_MS = 2_000;
const IDLE_REFETCH_MS = 30_000;

export function useWakeRequest(computerId: string) {
    const cache = useQueryClient();
    const queryKey = ["tasks", "wake", computerId];
    const query = useQuery({
        queryKey,
        queryFn: ({ signal }) => call(client.wake[":computerId"].$get({ param: { computerId } }, { init: { signal } })),
        refetchInterval: ({ state }) => state.data?.status === "PENDING" ? ACTIVE_REFETCH_MS : IDLE_REFETCH_MS,
    });
    const mutation = useMutation({
        mutationFn: () => call(client.wake.$post({ json: { computerId } })),
        onSuccess: (request) => { cache.setQueryData(queryKey, request); },
        onSettled: () => cache.invalidateQueries({ queryKey }),
    });
    return {
        request: query.data,
        isPending: query.isPending,
        isError: query.isError,
        busy: query.isPending || mutation.isPending || query.data?.status === "PENDING",
        submit: mutation.mutateAsync,
    };
}

export function useSyncTask(computerId: string) {
    const cache = useQueryClient();
    const queryKey = ["tasks", "sync", computerId];
    const query = useQuery({
        queryKey,
        queryFn: ({ signal }) => call(client.sync[":computerId"].$get({ param: { computerId } }, { init: { signal } })),
        refetchInterval: ({ state }) => isActiveTask(state.data?.status) ? ACTIVE_REFETCH_MS : IDLE_REFETCH_MS,
    });
    const mutation = useMutation({
        mutationFn: () => call(client.sync.$post({ json: { computerId } })),
        onSuccess: (task) => { cache.setQueryData(queryKey, task); },
        onSettled: () => cache.invalidateQueries({ queryKey }),
    });
    // The finished synchronization has reported a new inventory.
    const active = isActiveTask(query.data?.status);
    useEffect(() => {
        if (active) return () => void cache.invalidateQueries({ queryKey: computerKeys.all });
    }, [active, cache]);
    return {
        task: query.data,
        isPending: query.isPending,
        isError: query.isError,
        busy: query.isPending || mutation.isPending || query.data?.status === "PENDING",
        submit: mutation.mutateAsync,
    };
}

export type PowerAction = { taskType: PowerTask } | { cancelId: string };

export function usePowerTask(computerId: string) {
    const cache = useQueryClient();
    const queryKey = ["tasks", "power", computerId];
    const query = useQuery({
        queryKey,
        queryFn: ({ signal }) => call(client.power[":computerId"].$get({ param: { computerId } }, { init: { signal } })),
        refetchInterval: ({ state }) => isActiveTask(state.data?.status) ? ACTIVE_REFETCH_MS : IDLE_REFETCH_MS,
    });
    const mutation = useMutation({
        mutationFn: (action: PowerAction) => "cancelId" in action
            ? call(client.power[":taskId"].$delete({ param: { taskId: action.cancelId } }))
            : call(client.power.$post({ json: { computerId, taskType: action.taskType } })),
        onSuccess: (task) => { cache.setQueryData(queryKey, task); },
        onSettled: () => cache.invalidateQueries({ queryKey }),
    });
    return {
        task: query.data,
        isPending: query.isPending,
        isError: query.isError,
        busy: query.isPending || mutation.isPending || isActiveTask(query.data?.status),
        sending: mutation.isPending,
        submit: mutation.mutateAsync,
    };
}

/** Loads the status shown by `PowerActions` and reports when it is available. */
export function useTasksLoaded(computerId: string) {
    const power = usePowerTask(computerId);
    const wake = useWakeRequest(computerId);
    const sync = useSyncTask(computerId);
    return !power.isPending && !wake.isPending && !sync.isPending;
}
