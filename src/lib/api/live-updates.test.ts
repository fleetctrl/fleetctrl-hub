import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createLiveUpdates } from "./live-updates";

const tab = { hidden: false };
let queryClient: QueryClient;
let stops: (() => void)[] = [];

beforeEach(() => {
    tab.hidden = false;
    vi.stubGlobal("document", tab);
    queryClient = new QueryClient();
});

afterEach(() => {
    for (const stop of stops) stop();
    stops = [];
    queryClient.clear();
    vi.unstubAllGlobals();
});

/** A query on screen whose requests finish when the test says so. */
function show(queryKey: string[]) {
    const requests: (() => void)[] = [];
    const observer = new QueryObserver(queryClient, {
        queryKey,
        queryFn: () => new Promise<number>((resolve) => {
            const number = requests.length + 1;
            requests.push(() => resolve(number));
        }),
        staleTime: Infinity,
    });
    stops.push(observer.subscribe(() => {}));
    return { requests, data: () => queryClient.getQueryData(queryKey) };
}

test("a change reloads only the queries it affects", async () => {
    const groups = show(["groups", "static"]);
    const users = show(["users"]);
    groups.requests[0]();
    users.requests[0]();
    await vi.waitFor(() => expect(users.data()).toBe(1));

    createLiveUpdates(queryClient).apply(["groups", "topic-of-a-newer-server"]);
    await vi.waitFor(() => expect(groups.requests).toHaveLength(2));
    expect(users.requests).toHaveLength(1);
});

test("changes during a request don't cancel it, but load the query once more", async () => {
    const groups = show(["groups", "static"]);
    const updates = createLiveUpdates(queryClient);
    updates.apply(["groups"]);
    updates.apply(["groups"]);
    updates.apply(["groups"]);
    expect(groups.requests).toHaveLength(1);

    groups.requests[0]();
    await vi.waitFor(() => expect(groups.requests).toHaveLength(2));
    expect(groups.data()).toBe(1);
    groups.requests[1]();
    await vi.waitFor(() => expect(groups.data()).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(groups.requests).toHaveLength(2);
});

test("a hidden tab only marks its queries as outdated", async () => {
    const groups = show(["groups", "static"]);
    groups.requests[0]();
    await vi.waitFor(() => expect(groups.data()).toBe(1));

    tab.hidden = true;
    createLiveUpdates(queryClient).refreshAll();
    await vi.waitFor(() => expect(queryClient.getQueryState(["groups", "static"])?.isInvalidated).toBe(true));
    expect(groups.requests).toHaveLength(1);
});
