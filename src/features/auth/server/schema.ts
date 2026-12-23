import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, primaryId, timestamptz } from "@/server/db/columns";
import { roles } from "../contract";

// Better Auth core tables (matches `@better-auth/cli generate` for the pg drizzle adapter), plus the
// additional `role` field and the tables of its two-factor and passkey plugins. Text IDs preserve existing user and account references.

export const user = pgTable("user", {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    role: text({ enum: roles }).notNull().default("user"),
    twoFactorEnabled: boolean().notNull().default(false),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
}, (t) => [
    check("user_role_check", sql`${t.role} in ('user', 'administrator')`),
]);

export const invitations = pgTable("invitations", {
    id: primaryId(),
    email: text().notNull().unique(),
    role: text({ enum: roles }).notNull(),
    tokenHash: text().notNull().unique(),
    invitedBy: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamptz().notNull(),
}, (t) => [
    check("invitation_role_check", sql`${t.role} in ('user', 'administrator')`),
]);

export const session = pgTable("session", {
    id: text().primaryKey(),
    expiresAt: timestamptz().notNull(),
    token: text().notNull().unique(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
    ipAddress: text(),
    userAgent: text(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [
    index("session_user_id_idx").on(t.userId),
]);

export const account = pgTable("account", {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamptz(),
    refreshTokenExpiresAt: timestamptz(),
    scope: text(),
    password: text(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
}, (t) => [
    index("account_user_id_idx").on(t.userId),
]);

export const verification = pgTable("verification", {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
}, (t) => [
    index("verification_identifier_idx").on(t.identifier),
]);

// The secret and backup codes are encrypted with BETTER_AUTH_SECRET. A row can exist before the user
// confirms the first code, so only `user.twoFactorEnabled` says whether a second factor is required.
export const twoFactor = pgTable("two_factor", {
    id: text().primaryKey(),
    secret: text().notNull(),
    backupCodes: text().notNull(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [
    index("two_factor_user_id_idx").on(t.userId),
]);

export const passkey = pgTable("passkey", {
    id: text().primaryKey(),
    name: text(),
    publicKey: text().notNull(),
    userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    // WebAuthn signature counters are unsigned 32-bit.
    counter: bigint({ mode: "number" }).notNull(),
    deviceType: text().notNull(),
    backedUp: boolean().notNull(),
    transports: text(),
    createdAt: timestamptz().defaultNow(),
    aaguid: text(),
}, (t) => [
    index("passkey_user_id_idx").on(t.userId),
    uniqueIndex("passkey_credential_id_idx").on(t.credentialID),
]);
