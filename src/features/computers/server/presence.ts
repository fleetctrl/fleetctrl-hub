import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { CHANGES_CHANNEL, isPublicChange } from "@/server/changes";
import { KEEP_ALIVE_MS, withoutBuffering } from "@/server/http/sse";
import type { PubSub } from "@/server/pubsub";
import { mergePresence, PRESENCE_CHANNEL, presenceUpdateSchema, type PresenceUpdate } from "../contract";

const FLUSH_INTERVAL_MS = 1000;

/**
 * `GET /admin/computers/presence`: the dashboard's only event stream, because browsers allow just six
 * HTTP/1.1 connections per host. Carries the online status and what else changed.
 * Buffers NOTIFY payloads and flushes at most once per second as one `presence` event
 * (`[{ id, lastConnection, disconnectedAt? }]`); a 1000-device fleet produces ~17 heartbeats per second.
 * Changes of other data arrive the same way as one `changes` event with their topics (`["groups"]`).
 * Sends `resync` when the LISTEN connection was re-established, so the UI refetches.
 * Holds no database connection.
 */
export function presenceStream(c: Context, pubsub: PubSub, isAdministrator: boolean) {
    return withoutBuffering(streamSSE(c, async (stream) => {
        const pending = new Map<string, PresenceUpdate>();
        const changes = new Set<string>();
        let needsResync = false;

        const unsubscribe = pubsub.subscribe(PRESENCE_CHANNEL, (payload) => {
            let update: PresenceUpdate;
            try {
                const parsed = presenceUpdateSchema.safeParse(JSON.parse(payload));
                if (!parsed.success) return;
                update = parsed.data;
            } catch {
                return;
            }
            pending.set(update.id, { ...update, ...mergePresence(pending.get(update.id), update) });
        });
        const unsubscribeChanges = pubsub.subscribe(CHANGES_CHANNEL, (change) => {
            if (isAdministrator || isPublicChange(change)) changes.add(change);
        });
        const unsubscribeResync = pubsub.onResync(() => {
            needsResync = true;
        });
        const stop = () => {
            unsubscribe();
            unsubscribeChanges();
            unsubscribeResync();
        };
        stream.onAbort(stop);

        await stream.write(": connected\n\n");
        let lastWrite = Date.now();
        try {
            while (!stream.aborted && !stream.closed) {
                await stream.sleep(FLUSH_INTERVAL_MS);
                if (needsResync) {
                    needsResync = false;
                    await stream.writeSSE({ event: "resync", data: "{}" });
                    lastWrite = Date.now();
                }
                if (pending.size > 0) {
                    const batch = [...pending.values()];
                    pending.clear();
                    await stream.writeSSE({ event: "presence", data: JSON.stringify(batch) });
                    lastWrite = Date.now();
                }
                if (changes.size > 0) {
                    const topics = [...changes];
                    changes.clear();
                    await stream.writeSSE({ event: "changes", data: JSON.stringify(topics) });
                    lastWrite = Date.now();
                }
                if (Date.now() - lastWrite >= KEEP_ALIVE_MS) {
                    await stream.write(": keep-alive\n\n");
                    lastWrite = Date.now();
                }
            }
        } finally {
            stop();
        }
    }));
}
