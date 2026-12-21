import type { SessionEnv } from "@/features/auth/server";
import { validate } from "@/server/http/validate";
import { Hono } from "hono";
import type { AppDeps } from "@/server/deps";
import { DomainError } from "@/server/http/errors";
import { mapPage } from "@/server/pagination";
import {
    createEnrollmentTokenSchema,
    enrollmentDecisionSchema,
    enrollmentRequestParams,
    paginationQuerySchema,
} from "../contract";
import { decideEnrollmentRequest, getEnrollmentRequest } from "./enrollment-requests";
import {
    createEnrollmentToken,
    listEnrollmentTokens,
    listEnrollmentTokensPaginated,
    removeEnrollmentToken,
    toEnrollmentTokenItem,
} from "./service";

export function enrollmentTokensAdminRoutes(deps: AppDeps) {
    return new Hono()
        .get("/", validate("query", paginationQuerySchema), async (c) => {
            const result = await listEnrollmentTokensPaginated(deps.db, c.req.valid("query"));
            return c.json(mapPage(result, toEnrollmentTokenItem));
        })
        .get("/all", async (c) => {
            const rows = await listEnrollmentTokens(deps.db);
            return c.json(rows.map(toEnrollmentTokenItem));
        })
        .post("/", validate("json", createEnrollmentTokenSchema), async (c) => {
            c.header("Cache-Control", "no-store");
            return c.json(await createEnrollmentToken(deps.db, c.req.valid("json")));
        })
        .delete("/:id", async (c) => {
            await removeEnrollmentToken(deps.db, c.req.param("id"));
            return c.json({ success: true });
        });
}

export type EnrollmentTokensAdminRoutes = ReturnType<typeof enrollmentTokensAdminRoutes>;

export function enrollmentRequestsAdminRoutes(deps: AppDeps) {
    return new Hono<SessionEnv>()
        .use("*", async (c, next) => {
            c.header("Cache-Control", "no-store");
            await next();
        })
        .get("/:id", validate("param", enrollmentRequestParams), async (c) => {
            return c.json(await getEnrollmentRequest(deps.db, c.req.valid("param").id));
        })
        .post("/:id", validate("param", enrollmentRequestParams), validate("json", enrollmentDecisionSchema), async (c) => {
            if (c.req.header("Origin") !== new URL(deps.auth.siteUrl).origin) {
                throw new DomainError("Invalid origin.", 403);
            }
            return c.json(await decideEnrollmentRequest(deps.db, c.req.valid("param").id, c.get("userId"), c.req.valid("json")));
        });
}

export type EnrollmentRequestsAdminRoutes = ReturnType<typeof enrollmentRequestsAdminRoutes>;
