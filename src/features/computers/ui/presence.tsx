"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore, type PropsWithChildren } from "react";
import type { z } from "zod";
import { useCurrentTime } from "@/hooks/use-current-time";
import { createLiveUpdates } from "@/lib/api/live-updates";
import {
    changesEventSchema,
    isOnline,
    mergePresence,
    presenceEventSchema,
    type Presence,
    type PresenceUpdate,
} from "../contract";
import { computersApiBase } from "./api";

export { isOnline, mergePresence, ONLINE_WINDOW } from "../contract";

// Newest pushed presence per computer, shared by every component in the tab.
let latest = new Map<string, Presence>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function applyUpdates(updates: PresenceUpdate[]) {
    const next = new Map(latest);
    for (const update of updates) {
        next.set(update.id, mergePresence(next.get(update.id), update));
    }
    latest = next;
    for (const listener of listeners) listener();
}

const RECONNECT_MS = 10_000;

function parseEvent<T>(schema: z.ZodType<T>, data: string): T | undefined {
    try {
        return schema.safeParse(JSON.parse(data)).data;
    } catch {
        // malformed event; the next refetch corrects the state
        return undefined;
    }
}

/**
 * Opens one EventSource per tab to `GET /admin/computers/presence`, which pushes the online status
 * and announces changed data. Every (re)connect and every `resync` refetches all visible queries,
 * so changes missed while disconnected are not lost.
 */
export function LiveUpdatesProvider({ children }: PropsWithChildren) {
    const queryClient = useQueryClient();
    useEffect(() => {
        const updates = createLiveUpdates(queryClient);
        let source: EventSource;
        let retry: number | undefined;
        function connect() {
            source = new EventSource(`${computersApiBase}/presence`);
            source.addEventListener("open", updates.refreshAll);
            source.addEventListener("resync", updates.refreshAll);
            source.addEventListener("presence", (event) => {
                const presence = parseEvent(presenceEventSchema, event.data);
                if (presence) applyUpdates(presence);
            });
            source.addEventListener("changes", (event) => {
                const changes = parseEvent(changesEventSchema, event.data);
                if (changes) updates.apply(changes);
            });
            source.addEventListener("error", () => {
                // Browsers reconnect after a network failure, but give up on an error response,
                // such as a 502 from the proxy while the Hub restarts.
                if (source.readyState === EventSource.CLOSED) retry = window.setTimeout(connect, RECONNECT_MS);
            });
        }
        connect();
        return () => {
            window.clearTimeout(retry);
            source.close();
        };
    }, [queryClient]);
    return children;
}

/** Newest pushed presence, for components that summarize many computers. */
export function usePushedPresence(): ReadonlyMap<string, Presence> {
    return useSyncExternalStore(subscribe, () => latest, () => latest);
}

/**
 * Online status from the queried and the pushed presence combined. Losing the network needs
 * no event: the 10 s clock tick ages the timestamp out.
 */
export function useComputerStatus(computer: Presence & { id: string }) {
    const pushed = useSyncExternalStore(subscribe, () => latest.get(computer.id), () => undefined);
    const now = useCurrentTime();
    const presence = mergePresence(computer, pushed);
    return { lastConnection: presence.lastConnection, isOnline: isOnline(presence, now) };
}

/** Number of online computers among `computers`, live. */
export function useOnlineCount(computers: (Presence & { id: string })[]) {
    const pushed = usePushedPresence();
    const now = useCurrentTime();
    return computers.filter((computer) => isOnline(mergePresence(computer, pushed.get(computer.id)), now)).length;
}
