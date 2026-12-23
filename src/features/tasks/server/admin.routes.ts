import { Hono } from "hono";
import type { AppDeps } from "@/server/deps";
import { validate } from "@/server/http/validate";
import { powerTaskSchema, wakeRequestSchema } from "../contract";
import {
    cancelPowerTask,
    getLatestPowerTask,
    getLatestWakeRequest,
    getTasksByComputer,
    queuePowerTask,
    queueWakeRequest,
} from "./service";

export function tasksAdminRoutes(deps: AppDeps) {
    return new Hono()
        .get("/computer/:computerId", async (c) => c.json(await getTasksByComputer(deps.db, c.req.param("computerId"))))
        .get("/power/:computerId", async (c) => c.json(await getLatestPowerTask(deps.db, c.req.param("computerId"))))
        .post("/power", validate("json", powerTaskSchema), async (c) => {
            const { computerId, taskType } = c.req.valid("json");
            return c.json(await queuePowerTask(deps.db, computerId, taskType), 201);
        })
        .delete("/power/:taskId", async (c) => c.json(await cancelPowerTask(deps.db, c.req.param("taskId"))))
        .get("/wake/:computerId", async (c) => c.json(await getLatestWakeRequest(deps.db, c.req.param("computerId"))))
        .post("/wake", validate("json", wakeRequestSchema), async (c) =>
            c.json(await queueWakeRequest(deps.db, c.req.valid("json").computerId), 201))
        // Old dashboards may still try to submit RustDesk credentials here.
        .post("/", (c) => c.json({ error: "Remote control tasks are no longer supported" }, 410));
}

export type TasksAdminRoutes = ReturnType<typeof tasksAdminRoutes>;
