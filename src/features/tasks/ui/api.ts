"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hc } from "hono/client";
import { call } from "@/lib/api/call";
import { isActiveTask, type PowerTask } from "../contract";
import type { TasksAdminRoutes } from "../server/admin.routes";

const client = hc<TasksAdminRoutes>("/api/admin/tasks");

export type PowerAction = { taskType: PowerTask } | { cancelId: string };

export function usePowerTask(computerId: string) {
    const cache = useQueryClient();
    const queryKey = ["tasks", "power", computerId];
    const query = useQuery({
        queryKey,
        queryFn: ({ signal }) => call(client.power[":computerId"].$get({ param: { computerId } }, { init: { signal } })),
        refetchInterval: ({ state }) => isActiveTask(state.data?.status) ? 5_000 : 30_000,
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
        isError: query.isError,
        busy: query.isPending || mutation.isPending || isActiveTask(query.data?.status),
        sending: mutation.isPending,
        submit: mutation.mutateAsync,
    };
}
