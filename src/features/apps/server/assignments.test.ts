import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { computers } from "@/features/computers/server";
import { refreshAllDynamicGroups } from "@/features/groups/server";
import { dynamicComputerGroups } from "@/features/groups/server/schema";
import { createTestDatabase, type TestDatabase } from "@/server/testing/db";
import { getAssignedApps } from "./device.service";
import { apps, dynamicGroupReleases, releases } from "./schema";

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
        // IDs sort against creation order, like imported Convex IDs can.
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
