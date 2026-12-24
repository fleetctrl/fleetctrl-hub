/**
 * Postgres triggers (migration `0008_dashboard_changes`) announce committed changes here, so every
 * writer is covered, including jobs, Better Auth and FK cascades. The payload is a topic such as
 * `groups`, or `computer:<id>` for the inventory of one computer. It never carries data.
 * `src/lib/api/live-updates.ts` maps topics to the queries they affect. A new table shown in the
 * dashboard needs its own triggers; `changes.test.ts` checks that none is forgotten.
 */
export const CHANGES_CHANNEL = "dashboard_changes";

/** Topics about data that every signed-in user can read. The others are for administrators. */
export function isPublicChange(change: string) {
    return change === "computers" || change.startsWith("computer:");
}
