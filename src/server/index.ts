import { createServer as createHttpServer } from "node:http";
import { isIP } from "node:net";
import { getRequestListener } from "@hono/node-server";
import { Pool } from "pg";
import { createServer } from "./app";
import { startJobs } from "./cron";
import { createDatabase } from "./db/client";
import { readEnv } from "./env";
import { EventBus } from "./events";
import { createPgPubSub } from "./pubsub";
import { createS3Storage } from "./storage/s3";

async function main() {
    const env = readEnv();
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10, connectionTimeoutMillis: 10_000 });
    // Idle connections break when Postgres restarts; the pool replaces them. Unhandled, the event ends the process.
    pool.on("error", (error) => console.error("[db] idle connection lost:", error.message));
    const db = createDatabase(pool);
    const storage = createS3Storage({
        endpoint: env.S3_ENDPOINT,
        region: env.S3_REGION,
        bucket: env.S3_BUCKET,
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
    });
    await storage.ensureBucket();
    const pubsub = createPgPubSub(env.DATABASE_URL);

    const { app, jobs } = createServer({
        db,
        storage,
        pubsub,
        events: new EventBus(),
        tokens: { jwtSecret: env.JWT_SECRET, apiUrl: env.API_URL },
        auth: {
            secret: env.BETTER_AUTH_SECRET,
            siteUrl: env.SITE_URL,
            trustedOrigins: [env.SITE_URL],
            allowRegistration: env.ALLOW_REGISTRATION !== "false",
        },
    });

    const api = getRequestListener((request, bindings) => {
        // Better Auth uses X-Forwarded-For for rate limiting, even on direct HTTP connections.
        if (new URL(request.url).pathname.startsWith("/auth/")) {
            const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
            const peer = bindings.incoming.socket.remoteAddress;
            if (peer && !(env.TRUST_PROXY && forwarded && isIP(forwarded))) {
                request.headers.set("x-forwarded-for", peer);
            }
        }
        return app.fetch(request, bindings);
    }, { overrideGlobalObjects: false });
    const dashboard = process.argv.includes("--dashboard")
        ? (await import("next")).default({ dev: false, port: env.PORT, hostname: "0.0.0.0" })
        : undefined;
    await dashboard?.prepare();
    const render = dashboard?.getRequestHandler();

    // Dispatch before reading the body so uploads and SSE stream directly through Hono.
    const server = createHttpServer({ requestTimeout: 60 * 60 * 1000 }, (req, res) => {
        const url = req.url ?? "/";
        if (render && /^\/api(?:[/?]|$)/.test(url)) {
            // DPoP validation already includes /api in API_URL. Preserve the raw path and query.
            const rest = url.slice(4);
            req.url = rest.startsWith("/") ? rest : "/" + rest;
        } else if (render && !/^\/auth(?:[/?]|$)/.test(url)) {
            void render(req, res).catch((error) => {
                console.error("[dashboard]", error);
                if (!res.headersSent) res.writeHead(500);
                res.end();
            });
            return;
        }
        void api(req, res);
    });
    server.listen(env.PORT, "0.0.0.0");
    const cron = startJobs(db, jobs);
    console.log(`FleetCtrl listening on :${env.PORT}`);

    let stopping = false;
    const shutdown = async (signal: string) => {
        if (stopping) return;
        stopping = true;
        console.log(`${signal} received, shutting down`);
        cron.stop();
        server.close();
        await dashboard?.close();
        await pubsub.close();
        await pool.end();
        process.exit(0);
    };
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
    process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
