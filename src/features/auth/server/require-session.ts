import { createMiddleware } from "hono/factory";
import type { Role } from "../contract";
import type { Auth } from "./auth";

export type SessionEnv = {
    Variables: {
        userId: string;
        role: Role;
    };
};

export function requireSession(auth: Auth) {
    return createMiddleware<SessionEnv>(async (c, next) => {
        const session = await auth.api.getSession({ headers: c.req.raw.headers });
        if (!session) {
            return c.json({ error: "You must be logged in to perform this action" }, 401);
        }
        c.set("userId", session.user.id);
        c.set("role", session.user.role === "administrator" ? "administrator" : "user");
        await next();
    });
}

// Keep the list of ordinary user permissions explicit. New management routes
// require an administrator unless deliberately added here.
export const requireDashboardAccess = createMiddleware<SessionEnv>(async (c, next) => {
    const canReadComputers = c.req.method === "GET" && /^\/admin\/computers(?:\/[^/]+)?$/.test(c.req.path);
    if (c.get("role") !== "administrator" && !canReadComputers) {
        return c.json({ error: "Administrator access required." }, 403);
    }
    await next();
});
