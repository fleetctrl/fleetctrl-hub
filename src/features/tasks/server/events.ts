import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { recordDisconnect, recordPresence } from "@/features/computers/server";
import type { AppDeps } from "@/server/deps";
import { KEEP_ALIVE_MS, withoutBuffering } from "@/server/http/sse";
import { TASK_CHANNEL } from "./service";

/** Time for a client to come back after a lost stream before it counts as offline. */
const RECONNECT_GRACE_MS = 10_000;

/**
 * `GET /events`: tells a device to fetch `GET /tasks` right away. Events carry no data, so a lost
 * one only delays a task until the next regular poll. The first event covers tasks that were
 * queued before the stream opened. Holds no database connection.
 */
export async function deviceEventStream(
    c: Context,
    { db, pubsub }: Pick<AppDeps, "db" | "pubsub">,
    computerId: string,
    graceMs = RECONNECT_GRACE_MS,
) {
    const connectionId = crypto.randomUUID();
    await db.transaction((tx) => recordPresence(tx, computerId, connectionId));

    return withoutBuffering(streamSSE(c, async (stream) => {
        let hasTasks = true;
        let resume = () => {};
        const unsubscribe = pubsub.subscribe(TASK_CHANNEL, (id) => {
            if (id !== computerId) return;
            hasTasks = true;
            resume();
        });
        stream.onAbort(() => resume());

        try {
            while (!stream.aborted && !stream.closed) {
                if (hasTasks) {
                    hasTasks = false;
                    await stream.writeSSE({ event: "tasks", data: "{}" });
                } else {
                    await stream.write(": keep-alive\n\n");
                }
                // Something may have arrived during the write.
                if (hasTasks || stream.aborted) continue;
                await new Promise<void>((resolve) => {
                    const timer = setTimeout(resolve, KEEP_ALIVE_MS);
                    resume = () => {
                        clearTimeout(timer);
                        resolve();
                    };
                });
            }
        } finally {
            unsubscribe();
            const endedAt = new Date();
            setTimeout(() => {
                db.transaction((tx) => recordDisconnect(tx, computerId, connectionId, endedAt)).catch((error) =>
                    console.error("[events] disconnect not recorded:", error instanceof Error ? error.message : error));
            }, graceMs).unref();
        }
    }));
}
