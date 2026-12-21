import { index, integer, pgEnum, pgTable, text, boolean } from "drizzle-orm/pg-core";
import { createdAt, primaryId, timestamptz } from "@/server/db/columns";
import { computers } from "@/features/computers/server";

export const enrollmentTokens = pgTable("enrollment_tokens", {
    id: primaryId(),
    createdAt: createdAt(),
    tokenHash: text().notNull().unique(),
    name: text(),
    tokenFragment: text(),
    // -1 means unlimited.
    remainingUses: integer().notNull(),
    disabled: boolean().notNull().default(false),
    expiresAt: timestamptz(),
    lastUsedAt: timestamptz(),
}, (t) => [
    index("enrollment_tokens_created_at_idx").on(t.createdAt, t.id),
]);

export const refreshTokenStatus = pgEnum("refresh_token_status", ["ACTIVE", "ROTATED", "REVOKED", "EXPIRED"]);

export const refreshTokens = pgTable("refresh_tokens", {
    id: primaryId(),
    createdAt: createdAt(),
    computerId: text().notNull().references(() => computers.id, { onDelete: "cascade" }),
    tokenHash: text().notNull().unique(),
    jkt: text().notNull(),
    status: refreshTokenStatus().notNull(),
    expiresAt: timestamptz().notNull(),
    graceUntil: timestamptz(),
    lastUsedAt: timestamptz(),
}, (t) => [
    index("refresh_tokens_status_expires_at_idx").on(t.status, t.expiresAt),
    index("refresh_tokens_computer_status_idx").on(t.computerId, t.status),
]);

export type EnrollmentTokenRow = typeof enrollmentTokens.$inferSelect;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;

// Short-lived browser approvals. The device proves ownership of jkt on every poll.
export const enrollmentRequests = pgTable("enrollment_requests", {
    id: text().primaryKey(),
    name: text().notNull(),
    jkt: text().notNull(),
    codeHash: text().notNull(),
    attemptsLeft: integer().notNull().default(5),
    status: text({ enum: ["pending", "approved", "denied", "completed"] }).notNull().default("pending"),
    decidedBy: text(),
    computerId: text().references(() => computers.id, { onDelete: "cascade" }),
    expiresAt: timestamptz().notNull(),
}, (t) => [
    index("enrollment_requests_expiry_idx").on(t.expiresAt),
]);
