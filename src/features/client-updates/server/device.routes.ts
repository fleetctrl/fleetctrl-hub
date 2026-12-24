import { reportSchema } from "../contract";
import { offer, recordReport } from "./rollouts";
import { versionSortKey } from "@/server/version-sort-key";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { streamFile } from "@/features/files/server";
import type { AppDeps } from "@/server/deps";
import type { DeviceEnv } from "@/server/security/require-device";
import { getActiveVersion, getVersionForDownload } from "./service";

/** Public: the active client version. */
export function clientUpdatesPublicRoutes(deps: AppDeps) {
    return new Hono().get("/client/version", async (c) => {
        const version = await getActiveVersion(deps.db);
        return c.json(version || { version: null });
    });
}

/**
 * Runs after requireDevice: tells clients that report an outdated `X-Client-Version` about the
 * active version through the `X-Client-Update` response header. Failures never block the request.
 */
export function clientUpdateHeader(deps: AppDeps) {
    return createMiddleware<DeviceEnv>(async (c, next) => {
        const clientVersion = c.req.header("X-Client-Version");
        if (clientVersion) {
            try {
                const activeVersion = await offer(deps.db, c.var.computerId);
                if (activeVersion && versionSortKey(activeVersion.version) > versionSortKey(clientVersion)) {
                    c.header(
                        "X-Client-Update",
                        JSON.stringify({
                            version: activeVersion.version,
                            id: activeVersion.id,
                            hash: activeVersion.hash,
                        }),
                    );
                }
            } catch (e) {
                console.error("Client update check failed:", e);
            }
        }
        await next();
    });
}

export function clientUpdatesDeviceRoutes(deps: AppDeps) {
    return new Hono<DeviceEnv>()
        .post("/client/status", async (c) => {
            const data = reportSchema.safeParse(await c.req.json().catch(() => null));
            if (
                !data.success ||
                !(await recordReport(deps.db, c.var.computerId, data.data, c.req.header("X-Client-Version")))
            )
                return c.json({ error: "Invalid update report" }, 400);
            return c.json({ status: "ok" });
        })
        .get("/client/download/:versionId", async (c) => {
            const version = await getVersionForDownload(deps.db, c.req.param("versionId"));
            const response = version ? await streamFile(deps, version.fileId) : null;
            if (!response) {
                return c.json({ error: "Version not found" }, 404);
            }
            return response;
        });
}
