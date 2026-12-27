import type { ReleaseInput } from "../contract";
import { inArray } from "drizzle-orm";
import { groupMemberPairs, membershipsOfComputer } from "@/features/groups/server";
import type { Database } from "@/server/db/client";
import { computerGroupReleases, dynamicGroupReleases } from "./schema";

export type ReleaseAssignment = {
    releaseId: string;
    assignType: "include" | "exclude";
    action: "install" | "uninstall";
};

// Resolve multiple group assignments for the same release deterministically.
// Exclude always wins over include, independent of static/dynamic group order.
function resolveAssignments(assignments: ReleaseAssignment[]): ReleaseAssignment[] {
    const resolved = new Map<string, ReleaseAssignment>();
    for (const assignment of assignments) {
        const current = resolved.get(assignment.releaseId);
        if (!current || (assignment.assignType === "exclude" && current.assignType !== "exclude")) {
            resolved.set(assignment.releaseId, assignment);
        }
    }
    return [...resolved.values()];
}

/** Assignments reaching a computer through its static and dynamic groups, in membership order. */
export async function getReleaseAssignmentsForComputer(db: Database, computerId: string): Promise<ReleaseAssignment[]> {
    return getReleaseAssignmentsForGroups(db, await membershipsOfComputer(db, computerId));
}

export async function getReleaseAssignmentsForGroups(
    db: Database,
    { staticGroupIds, dynamicGroupIds }: Awaited<ReturnType<typeof membershipsOfComputer>>,
): Promise<ReleaseAssignment[]> {
    const [staticRows, dynamicRows] = await Promise.all([
        staticGroupIds.length > 0
            ? db.select().from(computerGroupReleases).where(inArray(computerGroupReleases.groupId, staticGroupIds))
            : [],
        dynamicGroupIds.length > 0
            ? db.select().from(dynamicGroupReleases).where(inArray(dynamicGroupReleases.groupId, dynamicGroupIds))
            : [],
    ]);
    const byMembership = <Row extends { groupId: string; createdAt: Date; id: string }>(rows: Row[], groupIds: string[]) =>
        [...rows].sort((a, b) =>
            groupIds.indexOf(a.groupId) - groupIds.indexOf(b.groupId)
            || a.createdAt.getTime() - b.createdAt.getTime()
            || (a.id < b.id ? -1 : 1));

    return resolveAssignments(
        [...byMembership(staticRows, staticGroupIds), ...byMembership(dynamicRows, dynamicGroupIds)].map((row) => ({
            releaseId: row.releaseId,
            assignType: row.assignType,
            action: row.action,
        })),
    );
}

export async function hasAssignedReleaseAccess(db: Database, computerId: string, releaseId: string) {
    const assignments = await getReleaseAssignmentsForComputer(db, computerId);
    return assignments.some((assignment) => assignment.releaseId === releaseId && assignment.assignType !== "exclude");
}

/** Count each machine once. Conflicting includes are shown separately so the
 * admin can resolve them without relying on membership order. */
export async function previewAssignments(db: Database, input: ReleaseInput["assignments"]) {
    const byGroup = new Map<string, "install" | "uninstall" | "excluded">();
    for (const action of ["install", "uninstall"] as const) {
        for (const group of input[`${action}Groups`]) {
            byGroup.set(`${group.groupType}/${group.groupId}`, group.mode === "exclude" ? "excluded" : action);
        }
    }
    const devices = new Map<string, Set<string>>();
    for (const kind of ["static", "dynamic"] as const) {
        const ids = [...input.installGroups, ...input.uninstallGroups].filter(g => g.groupType === kind).map(g => g.groupId);
        for (const row of await groupMemberPairs(db, ids, kind === "dynamic")) {
            const action = byGroup.get(`${kind}/${row.groupId}`);
            if (!action) continue;
            const actions = devices.get(row.computerId) ?? new Set<string>();
            actions.add(action);
            devices.set(row.computerId, actions);
        }
    }
    const counts = { install: 0, uninstall: 0, excluded: 0, overlap: 0 };
    for (const actions of devices.values()) {
        if (actions.has("excluded")) counts.excluded++;
        else if (actions.size > 1) counts.overlap++;
        else if (actions.has("install")) counts.install++;
        else counts.uninstall++;
    }
    return counts;
}
