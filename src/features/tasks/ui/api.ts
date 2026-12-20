"use client";

import { hc } from "hono/client";
import { call } from "@/lib/api/call";
import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/lib/api/hooks";
import type { TasksAdminRoutes } from "../server/admin.routes";

const client = hc<TasksAdminRoutes>("/api/admin/tasks");

export const taskKeys = {
    all: ["tasks"] as const,
};

/** Tasks of one computer and a creator for new ones (the computer page's activity tab). */
export function useComputerTasks(computerId: string, enabled = true) {
    const { data: tasks } = useQuery({
        enabled,
        queryKey: [...taskKeys.all, "computer", computerId],
        queryFn: () => call(client.computer[":computerId"].$get({ param: { computerId } })),
        refetchInterval: query => query.state.data?.some(task =>
            task.status === "PENDING" || task.status === "IN_PROGRESS") ? 10000 : false,
        throwOnError: (_error, query) => query.state.data === undefined,
    });
    const createTask = useApiMutation((args: {
        computerId: string;
        taskType: "SET_PASSWD" | "SET_NETWORK_STRING";
        taskData?: unknown;
    }) => call(client.index.$post({ json: args })));
    return { tasks, createTask };
}
