import { z } from "zod";

export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "SUCCESS", "ERROR"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export function isActiveTask(status?: TaskStatus | "CANCELLED") {
    return status === "PENDING" || status === "IN_PROGRESS";
}

export const POWER_TASKS = ["RESTART", "SHUTDOWN"] as const;
export type PowerTask = (typeof POWER_TASKS)[number];

/** Body of the requests that only name a computer (wake, sync). */
export const computerRequestSchema = z.strictObject({ computerId: z.string().trim().min(1) });

export const powerTaskSchema = z.strictObject({
    computerId: z.string().trim().min(1),
    taskType: z.enum(POWER_TASKS),
});
