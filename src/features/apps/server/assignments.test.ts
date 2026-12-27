import { previewAssignments } from "./assignments";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { computers } from "@/features/computers/server";
import { refreshAllDynamicGroups } from "@/features/groups/server";
import { dynamicComputerGroups } from "@/features/groups/server/schema";
import { createTestDatabase, type TestDatabase } from "@/server/testing/db";
import { getComputerAssignments } from "./admin.service";
import { getAssignedApps } from "./device.service";
import { apps, computerAppsInstalls, dynamicGroupReleases, releases } from "./schema";

let t: TestDatabase;

beforeEach(async () => {
    t = await createTestDatabase();
});

afterEach(async () => {
    await t.close();
});

describe("order of assigned releases", () => {
    // The client installs the last release of an app it is sent, so a reordering is a version change.
    test("follows the creation order of dynamic groups, however memberships are refreshed", async () => {
        const [computer] = await t.db.insert(computers).values({ name: "pc", os: "Windows 11" }).returning();
        const [app] = await t.db.insert(apps).values({ displayName: "App", publisher: "P", autoUpdate: false }).returning();
        // IDs sort against creation order, as existing client IDs can.
        const groups = ["z", "m", "a"];
        for (const [index, id] of groups.entries()) {
            const createdAt = new Date(1_700_000_000_000 + index * 1000);
            await t.db.insert(dynamicComputerGroups).values({
                id, createdAt, displayName: id, ruleExpression: { property: "os", operator: "contains", value: "Windows" },
            });
            await t.db.insert(releases).values({ id: `release-${id}`, appId: app.id, version: String(index), versionSortKey: String(index), installerType: "winget", uninstallPrevious: false });
            await t.db.insert(dynamicGroupReleases).values({ releaseId: `release-${id}`, groupId: id, assignType: "include", action: "install" });
        }
        const order = async () => (await getAssignedApps(t.db, computer.id))[0].releases.map((release) => release.id);
        const expected = groups.map((id) => `release-${id}`);

        await t.db.transaction((tx) => refreshAllDynamicGroups(tx));
        expect(await order()).toEqual(expected);
        // An updated row moves to the end of the table, which changes the order of an unsorted scan.
        await t.db.update(dynamicComputerGroups).set({ description: "edited" }).where(eq(dynamicComputerGroups.id, "z"));
        await t.db.transaction((tx) => refreshAllDynamicGroups(tx));
        expect(await order()).toEqual(expected);
    });
});

test("the computer inspector resolves the client's target and keeps a previous version's status separate", async () => {
    const { db } = t;
    const [pc, other] = await db.insert(computers).values([{ name: "pc", os: "Windows" }, { name: "other" }]).returning();
    const [app] = await db.insert(apps).values({ displayName: "Editor", publisher: "P", autoUpdate: false }).returning();
    const ruleExpression = { property: "os", operator: "contains", value: "Windows" } as const;
    const [group, excluded] = await db.insert(dynamicComputerGroups).values([
        { displayName: "Windows PCs", ruleExpression },
        { displayName: "Testers", ruleExpression },
    ]).returning();
    await db.transaction((tx) => refreshAllDynamicGroups(tx));

    for (const [index, version] of ["3", "2", "4", "5"].entries()) {
        await db.insert(releases).values({
            id: version, appId: app.id, version, versionSortKey: version, installerType: "winget",
            uninstallPrevious: false, disabledAt: version === "5" ? new Date() : null,
        });
        await db.insert(dynamicGroupReleases).values({
            releaseId: version, groupId: group.id, assignType: "include",
            action: version === "2" ? "uninstall" : "install", createdAt: new Date(1000 * index),
        });
    }
    await db.insert(dynamicGroupReleases).values({
        releaseId: "4", groupId: excluded.id, assignType: "exclude", action: "install",
    });
    await db.insert(computerAppsInstalls).values([
        { computerId: pc.id, appId: app.id, releaseId: "3", status: "ERROR", error: "Exit code 1603", reinstallRequestedAt: new Date(5000) },
        { computerId: other.id, appId: app.id, releaseId: "3", status: "INSTALLED" },
    ]);

    const result = await getComputerAssignments(db, pc.id);
    expect(result.dynamicGroups.map((item) => item.name)).toEqual(["Testers", "Windows PCs"]);
    expect(result.apps).toEqual([expect.objectContaining({
        id: app.id, version: "2", action: "uninstall", status: "ERROR",
        reportedVersion: "3", error: "Exit code 1603", reinstallPending: true,
    })]);
    expect(await getComputerAssignments(db, other.id)).toEqual({ apps: [], staticGroups: [], dynamicGroups: [] });
    await db.update(releases).set({ disabledAt: new Date() });
    expect((await getComputerAssignments(db, pc.id)).apps).toEqual([]);
});

test("preview deduplicates members and exclusions override conflicting actions", async () => {
    const { db } = t;
    await db.insert(computers).values({ name: "pc", os: "Windows" });
    const [first, second, third] = await db.insert(dynamicComputerGroups).values(["a","b","c"].map(displayName =>
        ({ displayName, ruleExpression: { property: "os", operator: "contains", value: "Windows" } as const })
    )).returning();
    await db.transaction(tx => refreshAllDynamicGroups(tx));
    const include = (groupId: string) => ({ groupType: "dynamic", groupId, mode: "include" } as const);
    const groups = [include(first.id), include(second.id)];
    expect(await previewAssignments(db, { installGroups: groups, uninstallGroups: [] })).toEqual({ install: 1, uninstall: 0, overlap: 0, excluded: 0 });
    expect(await previewAssignments(db, { installGroups: groups, uninstallGroups: [include(third.id)] })).toEqual({ install: 0, uninstall: 0, overlap: 1, excluded: 0 });
    expect(await previewAssignments(db, { installGroups: [include(first.id), { ...include(second.id), mode: "exclude" }], uninstallGroups: [include(third.id)] })).toEqual({ install: 0, uninstall: 0, overlap: 0, excluded: 1 });
});
