import { Hono } from "hono";
import type { AppDeps } from "@/server/deps";
import { adminErrorHandler, DomainError } from "@/server/http/errors";
import { validate } from "@/server/http/validate";
import {
    acceptInvitationSchema,
    changeRoleSchema,
    createUserSchema,
    invitationTokenSchema,
    inviteUserSchema,
    setupSchema,
} from "../contract";
import type { SessionEnv } from "./require-session";
import {
    acceptInvitation,
    changeUser,
    createUser,
    hasUsers,
    inviteUser,
    listDirectory,
    previewInvitation,
    resetSignInSecurity,
    revokeInvitation,
    setupAdministrator,
} from "./service";

export function usersAdminRoutes(deps: AppDeps) {
    return new Hono<SessionEnv>()
        .use("*", async (c, next) => {
            c.header("Cache-Control", "no-store");
            if (c.req.method !== "GET" && c.req.header("Origin") !== new URL(deps.auth.siteUrl).origin) {
                throw new DomainError("Invalid origin.", 403);
            }
            await next();
        })
        .get("/", async (c) => c.json(await listDirectory(deps.db)))
        .post("/", validate("json", createUserSchema), async (c) =>
            c.json(await createUser(deps.db, c.get("userId"), c.req.valid("json")), 201))
        .patch("/:id", validate("json", changeRoleSchema), async (c) =>
            c.json(await changeUser(deps.db, c.get("userId"), c.req.param("id"), c.req.valid("json").role)))
        .delete("/:id", async (c) => c.json(await changeUser(deps.db, c.get("userId"), c.req.param("id"), "remove")))
        .delete("/:id/sign-in-security", async (c) =>
            c.json(await resetSignInSecurity(deps.db, c.get("userId"), c.req.param("id"))))
        .post("/invitations", validate("json", inviteUserSchema), async (c) => {
            const result = await inviteUser(deps.db, c.get("userId"), c.req.valid("json"));
            const url = new URL("/sign-in/invite", deps.auth.siteUrl);
            url.hash = result.token;
            return c.json({ url: url.href, expiresAt: result.expiresAt }, 201);
        })
        .delete("/invitations/:id", async (c) =>
            c.json(await revokeInvitation(deps.db, c.get("userId"), c.req.param("id"))));
}

// Invitation tokens are carried in POST bodies, never in the HTTP request URL.
export function accessPublicRoutes(deps: AppDeps) {
    return new Hono()
        .onError(adminErrorHandler)
        .use("*", async (c, next) => {
            c.header("Cache-Control", "no-store");
            await next();
        })
        .get("/setup", async (c) => c.json({ available: !(await hasUsers(deps.db)) }))
        .post("/setup", validate("json", setupSchema), async (c) => {
            if (c.req.header("Origin") !== new URL(deps.auth.siteUrl).origin) {
                throw new DomainError("Invalid origin.", 403);
            }
            return c.json(await setupAdministrator(deps.db, c.req.valid("json")), 201);
        })
        .post("/preview", validate("json", invitationTokenSchema), async (c) =>
            c.json(await previewInvitation(deps.db, c.req.valid("json").token)))
        .post("/accept", validate("json", acceptInvitationSchema), async (c) =>
            c.json(await acceptInvitation(deps.db, c.req.valid("json")), 201));
}

export type UsersAdminRoutes = ReturnType<typeof usersAdminRoutes>;
export type AccessPublicRoutes = ReturnType<typeof accessPublicRoutes>;
