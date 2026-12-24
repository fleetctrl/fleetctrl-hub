import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** Queries that show data of each topic, including names displayed by other features. */
const queriesByTopic = new Map<string, (id: string) => QueryKey[]>([
    ["computers", () => [["computers"], ["groups"], ["apps"]]],
    ["computer", (id) => [["computers", "detail", id], ["computers", "details", id]]],
    ["software", () => [["computers", "software"]]],
    ["groups", () => [["groups"], ["apps"]]],
    ["apps", () => [["apps"]]],
    ["tasks", () => [["tasks"]]],
    ["client-updates", () => [["client-updates"]]],
    ["client-progress", () => [["client-updates", "progress"]]],
    ["enrollment-tokens", () => [["enrollment-tokens"]]],
    ["users", () => [["users"]]],
]);

/** Query keys affected by a change such as `groups` or `computer:<id>`; none for an unknown topic. */
export function queriesAffectedBy(change: string): QueryKey[] {
    const [topic, id = ""] = change.split(":", 2);
    return queriesByTopic.get(topic)?.(id) ?? [];
}

const EVERYTHING: QueryKey = [];

/**
 * Refetches the queries affected by pushed changes, one round at a time. A busy fleet can announce
 * changes faster than a slow query loads, so a round never cancels a running request: it waits for
 * it and loads the query again, because that request may have missed the change.
 */
export function createLiveUpdates(queryClient: QueryClient) {
    const pending = new Map<string, QueryKey>();
    let running = false;

    async function run() {
        if (running) return;
        running = true;
        while (pending.size > 0) {
            const keys = [...pending.values()];
            pending.clear();
            // A hidden tab only marks its queries; they reload when the user comes back.
            const hidden = document.hidden;
            if (!hidden) add(keys.filter((queryKey) => queryClient.isFetching({ queryKey }) > 0));
            await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries(
                { queryKey, refetchType: hidden ? "none" : "active" },
                { cancelRefetch: false },
            )));
        }
        running = false;
    }

    function add(keys: QueryKey[]) {
        for (const key of keys) pending.set(JSON.stringify(key), key);
    }

    return {
        apply(changes: string[]) {
            add(changes.flatMap(queriesAffectedBy));
            void run();
        },
        /** After a lost connection, when it is unknown what changed. */
        refreshAll() {
            add([EVERYTHING]);
            void run();
        },
    };
}
