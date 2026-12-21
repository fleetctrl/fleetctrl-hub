import { Hono } from "hono";
import type { AppDeps } from "@/server/deps";
import { getTasksByComputer } from "./service";

export function tasksAdminRoutes(deps: AppDeps) {
    return new Hono()
        .get("/computer/:computerId", async (c) => c.json(await getTasksByComputer(deps.db, c.req.param("computerId"))))
        // Both task types controlled RustDesk. Older dashboards may still try to submit them.
        .post("/", (c) => c.json({ error: "Remote control tasks are no longer supported" }, 410));
}

export type TasksAdminRoutes = ReturnType<typeof tasksAdminRoutes>;
