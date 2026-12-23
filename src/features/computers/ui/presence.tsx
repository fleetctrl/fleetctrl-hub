"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore, type PropsWithChildren } from "react";
import { useCurrentTime } from "@/hooks/use-current-time";
import { isOnline, mergePresence, presenceEventSchema, type Presence, type PresenceUpdate } from "../contract";
import { computerKeys, computersApiBase, type ComputerListItem } from "./api";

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

/**
 * Opens one EventSource per tab to `GET /admin/computers/presence`. Every (re)connect and every
 * `resync` refetches computer queries, so updates missed while disconnected are not lost.
 */
export function ComputerPresenceProvider({ children }: PropsWithChildren) {
    const queryClient = useQueryClient();
    useEffect(() => {
        const source = new EventSource(`${computersApiBase}/presence`);
        const resync = () => void queryClient.invalidateQueries({ queryKey: computerKeys.all });
        source.addEventListener("open", resync);
        source.addEventListener("resync", resync);
        source.addEventListener("presence", (event) => {
            try {
                const parsed = presenceEventSchema.safeParse(JSON.parse(event.data));
                if (!parsed.success) return;
                const newIds = parsed.data.filter(update => !latest.has(update.id));
                applyUpdates(parsed.data);
                if (newIds.length) {
                    // A first check-in can belong to a machine enrolled while the fleet is open.
                    const list = queryClient.getQueryData<ComputerListItem[]>(computerKeys.list);
                    if (list) {
                        const known = new Set(list.map(computer => computer.id));
                        if (newIds.some(update => !known.has(update.id))) {
                            void queryClient.invalidateQueries({ queryKey: computerKeys.list });
                        }
                    }
                }
            } catch {
                // malformed event; the next refetch corrects the state
            }
        });
        return () => source.close();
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
