import { validate } from "@/server/http/validate";
import { Hono } from "hono";
import type { SessionEnv } from "@/features/auth/server";
import type { AppDeps } from "@/server/deps";
import { mapPage } from "@/server/pagination";
import { listComputersQuerySchema, softwareInstallationsQuerySchema } from "../contract";
import { toComputerDetail, toComputerDetails, toComputerListItem, toComputerTableRow } from "./dto";
import { presenceStream } from "./presence";
import { getComputer, getComputerDetails, listComputers, listComputersPaginated, removeComputer } from "./service";
import { listSoftware, listSoftwareInstallations } from "./software";

export function computersAdminRoutes(deps: AppDeps) {
    return new Hono<SessionEnv>()
        .get("/", validate("query", listComputersQuerySchema), async (c) => {
            const query = c.req.valid("query");
            const result = await listComputersPaginated(deps.db, { ...query, sortDesc: query.sortDesc === "true" });
            return c.json(mapPage(result, toComputerTableRow));
        })
        .get("/all", async (c) => {
            const rows = await listComputers(deps.db);
            return c.json(rows.map(toComputerListItem));
        })
        .get("/presence", (c) => presenceStream(c, deps.pubsub, c.var.role === "administrator"))
        .get("/:id", async (c) => {
            const computer = await getComputer(deps.db, c.req.param("id"));
            return c.json(computer ? toComputerDetail(computer, c.var.role === "administrator") : null);
        })
        // Installed software and serial numbers: `requireDashboardAccess` allows only administrators here.
        .get("/:id/details", async (c) => {
            const details = await getComputerDetails(deps.db, c.req.param("id"));
            return c.json(details && toComputerDetails(details));
        })
        .delete("/:id", async (c) => {
            await removeComputer(deps.db, c.req.param("id"));
            return c.json({ success: true });
        });
}

/** Mounted outside `/computers`, where `requireDashboardAccess` lets every user read one path level. */
export function softwareAdminRoutes(deps: AppDeps) {
    return new Hono<SessionEnv>()
        .get("/", async (c) => c.json(await listSoftware(deps.db)))
        .get("/installations", validate("query", softwareInstallationsQuerySchema), async (c) =>
            c.json(await listSoftwareInstallations(deps.db, c.req.valid("query").key)));
}

export type SoftwareAdminRoutes = ReturnType<typeof softwareAdminRoutes>;
export type ComputersAdminRoutes = ReturnType<typeof computersAdminRoutes>;
