import { getAutomation, setAutomation } from "./jobs";
import { automationSchema } from "../contract";
import { z } from "zod";
import { checkMsi, githubReleases, importRelease } from "./packages";
import { progress, startRollout, changeRollout } from "./rollouts";
import { streamFile } from "@/features/files/server";
import { NotFoundError } from "@/server/http/errors";
import { validate } from "@/server/http/validate";
import { Hono } from "hono";
import type { AppDeps } from "@/server/deps";
import { mapPage } from "@/server/pagination";
import { startSchema, actionSchema, createClientUpdateSchema, paginationQuerySchema } from "../contract";
import {
    createClientUpdate,
    deactivateClientUpdate,
    getActiveClientUpdate,
    getVersionForDownload,
    isMsiInstaller,
    listClientUpdates,
    listClientUpdatesPaginated,
    removeClientUpdate,
    setActiveClientUpdate,
    toClientUpdateDoc,
} from "./service";

export function clientUpdatesAdminRoutes(deps: AppDeps) {
    const { db } = deps;
    async function validateRelease(id: string) {
        const release = await getVersionForDownload(db, id);
        if (!release) throw new NotFoundError("Version not found");
        await checkMsi(deps, release.fileId);
    }
    return new Hono()
        .get("/", validate("query", paginationQuerySchema), async (c) =>
            c.json(mapPage(await listClientUpdatesPaginated(db, c.req.valid("query")), toClientUpdateDoc)),
        )
        .get("/automation", async (c) => c.json(await getAutomation(db)))
        .post("/automation", validate("json", automationSchema), async (c) =>
            c.json(await setAutomation(db, c.req.valid("json"))),
        )
        .get("/progress", async (c) => c.json(await progress(db)))
        .post("/rollout", validate("json", startSchema), async (c) => {
            const input = c.req.valid("json");
            await validateRelease(input.updateId);
            return c.json(await startRollout(db, input));
        })
        .post("/control", validate("json", actionSchema), async (c) =>
            c.json(await changeRollout(db, c.req.valid("json"))),
        )
        .get("/github", async (c) => c.json(await githubReleases()))
        .post("/github", validate("json", z.object({ tag: z.string() })), async (c) =>
            c.json(await importRelease(deps, c.req.valid("json").tag)),
        )
        .get("/all", async (c) => c.json((await listClientUpdates(db)).map(toClientUpdateDoc)))
        .get("/active", async (c) => {
            const active = await getActiveClientUpdate(db);
            return c.json(active ? { ...toClientUpdateDoc(active), hasInstaller: isMsiInstaller(active) } : null);
        })
        .get("/installer", async () => {
            const active = await getActiveClientUpdate(db);
            const file = active && isMsiInstaller(active) ? await streamFile(deps, active.fileId) : null;
            if (!file) throw new NotFoundError("No active Windows installer.");
            file.headers.set("Content-Disposition", 'attachment; filename="FleetCtrl.msi"');
            file.headers.set("Content-Type", "application/octet-stream");
            file.headers.set("Cache-Control", "private, no-store");
            return file;
        })
        .post("/", validate("json", createClientUpdateSchema), async (c) => {
            await checkMsi(deps, c.req.valid("json").storageId);
            return c.json(await createClientUpdate(db, c.req.valid("json")));
        })
        .post("/:id/activate", async (c) => {
            await validateRelease(c.req.param("id"));
            return c.json(await setActiveClientUpdate(db, c.req.param("id")));
        })
        .post("/:id/deactivate", async (c) => c.json(await deactivateClientUpdate(db, c.req.param("id"))))
        .delete("/:id", async (c) => c.json(await removeClientUpdate(db, c.req.param("id"))));
}

export type ClientUpdatesAdminRoutes = ReturnType<typeof clientUpdatesAdminRoutes>;
