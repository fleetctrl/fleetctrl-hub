import { computerGroups, dynamicComputerGroups } from "@/features/groups/server";
import { computers } from "@/features/computers/server";
import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, pgTable, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, primaryId, timestamptz } from "@/server/db/columns";
import { files } from "@/features/files/server";

export const clientUpdates = pgTable(
    "client_updates",
    {
        id: primaryId(),
        createdAt: createdAt(),
        version: text().notNull(),
        fileId: text()
            .notNull()
            .references(() => files.id, { onDelete: "restrict" }),
        hash: text().notNull(),
        byteSize: bigint({ mode: "number" }).notNull(),
        fileName: text(),
        mimeType: text(),
        isActive: boolean().notNull().default(false),
        notes: text(),
        versionSortKey: text().notNull(),
    },
    (t) => [
        index("client_updates_version_idx").on(t.version),
        index("client_updates_version_sort_idx").on(t.versionSortKey, t.id),
        index("client_updates_file_idx").on(t.fileId),
        // Backstop for setActive: at most one version is advertised to clients.
        uniqueIndex("client_updates_single_active")
            .on(t.isActive)
            .where(sql`is_active`),
    ],
);

export type ClientUpdateRow = typeof clientUpdates.$inferSelect;

export const rollouts = pgTable("client_rollouts", {
    id: primaryId(),
    slot: integer().notNull().default(1).unique(),
    updateId: text()
        .notNull()
        .references(() => clientUpdates.id, { onDelete: "restrict" }),
    wave: integer().notNull().default(0),
    since: createdAt(),
    resumedAt: timestamptz(),
    paused: boolean().notNull().default(false),
    automatic: boolean().notNull(),
    managed: boolean().notNull().default(false),
});

export const targets = pgTable("client_rollout_targets", {
    computerId: text()
        .primaryKey()
        .references(() => computers.id, { onDelete: "cascade" }),
    rolloutId: text()
        .notNull()
        .references(() => rollouts.id, { onDelete: "cascade" }),
    wave: integer().notNull(),
});

export const reports = pgTable(
    "client_update_reports",
    {
        updateId: text()
            .notNull()
            .references(() => clientUpdates.id, { onDelete: "cascade" }),
        computerId: text()
            .notNull()
            .references(() => computers.id, { onDelete: "cascade" }),
        status: text().notNull(),
        message: text(),
        retryAt: timestamptz(),
        reportedAt: createdAt(),
    },
    (t) => [primaryKey({ columns: [t.updateId, t.computerId] })],
);

export const automation = pgTable("client_update_automation", {
    slot: integer().primaryKey().default(1),
    staticId: text().references(() => computerGroups.id, { onDelete: "cascade" }),
    dynamicId: text().references(() => dynamicComputerGroups.id, { onDelete: "cascade" }),
    runId: text().references(() => rollouts.id, { onDelete: "set null" }),
    checkedAt: timestamptz(),
    error: text(),
});
