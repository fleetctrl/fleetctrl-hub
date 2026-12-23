import { index, jsonb, pgEnum, pgTable, text } from "drizzle-orm/pg-core";
import { createdAt, primaryId, timestamptz } from "@/server/db/columns";
import { computers } from "@/features/computers/server";
import { POWER_TASKS, TASK_STATUSES } from "../contract";

export const taskType = pgEnum("task_type", ["SET_PASSWD", "SET_NETWORK_STRING", ...POWER_TASKS, "WAKE", "SYNC"]);
export const taskStatus = pgEnum("task_status", [...TASK_STATUSES, "CANCELLED"]);

/** An administrator's request to wake a computer. Its WAKE tasks belong to the PCs that send the packet. */
export const wakeRequests = pgTable("wake_requests", {
    id: primaryId(),
    createdAt: createdAt(),
    computerId: text().notNull().references(() => computers.id, { onDelete: "cascade" }),
}, (t) => [
    index("wake_requests_computer_idx").on(t.computerId, t.createdAt),
]);

export const tasks = pgTable("tasks", {
    id: primaryId(),
    createdAt: createdAt(),
    computerId: text().notNull().references(() => computers.id, { onDelete: "cascade" }),
    taskType: taskType().notNull(),
    status: taskStatus().notNull(),
    taskData: jsonb(),
    wakeRequestId: text().references(() => wakeRequests.id, { onDelete: "cascade" }),
    error: text(),
    startedAt: timestamptz(),
    finishAt: timestamptz(),
}, (t) => [
    index("tasks_computer_status_idx").on(t.computerId, t.status),
    index("tasks_wake_request_idx").on(t.wakeRequestId),
]);

export type TaskRow = typeof tasks.$inferSelect;
