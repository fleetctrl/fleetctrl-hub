export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "SUCCESS", "ERROR"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
