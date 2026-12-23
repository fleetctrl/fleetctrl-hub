import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, count, eq, gt, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "@/server/db/client";
import { uuidv7 } from "@/server/db/id";
import { DomainError, NotFoundError } from "@/server/http/errors";
import { hashToken } from "@/server/security/jwt";
import type { acceptInvitationSchema, createUserSchema, inviteUserSchema, Role, setupSchema } from "../contract";
import { account, invitations, passkey, session, twoFactor, user, verification } from "./schema";

const invitationLifetime = 7 * 24 * 60 * 60 * 1000;

export async function hasUsers(db: Database) {
    return (await db.select({ id: user.id }).from(user).limit(1)).length > 0;
}

// Serialize infrequent account changes across replicas, including initial setup.
// Re-check the caller after taking the lock so two admins cannot remove each other.
async function lockDirectory(tx: Database, actorId?: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('fleetctrl:user-directory'))`);
    if (actorId) {
        const [actor] = await tx.select({ role: user.role }).from(user).where(eq(user.id, actorId));
        if (actor?.role !== "administrator") throw new DomainError("Administrator access required.", 403);
    }
}

export async function listDirectory(db: Database) {
    const users = await db.select({
        id: user.id, name: user.name, email: user.email, role: user.role, createdAt: user.createdAt,
        twoFactorEnabled: user.twoFactorEnabled, passkeys: count(passkey.id),
    }).from(user).leftJoin(passkey, eq(passkey.userId, user.id)).groupBy(user.id).orderBy(user.name, user.email);
    const pending = await db.select({
        id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt,
    }).from(invitations).where(gt(invitations.expiresAt, new Date())).orderBy(invitations.email);
    return {
        users: users.map((entry) => ({ ...entry, createdAt: entry.createdAt.getTime() })),
        invitations: pending.map((entry) => ({ ...entry, expiresAt: entry.expiresAt.getTime() })),
    };
}

async function checkEmail(tx: Database, email: string) {
    const [existing] = await tx.select({ id: user.id }).from(user).where(sql`lower(${user.email}) = ${email}`);
    if (existing) throw new DomainError("An account already uses this email.", 409);
    const [pending] = await tx.select().from(invitations).where(eq(invitations.email, email));
    if (pending && pending.expiresAt.getTime() > Date.now()) {
        throw new DomainError("There is already an invitation for this email. Revoke it first.", 409);
    }
    if (pending) await tx.delete(invitations).where(eq(invitations.id, pending.id));
}

// Create a Better Auth credential without signing in as the new user or setting cookies.
async function insertCredential(tx: Database, data: { name: string; email: string; role: Role }, passwordHash: string) {
    const id = uuidv7();
    await tx.insert(user).values({ id, name: data.name, email: data.email, role: data.role });
    await tx.insert(account).values({
        id: uuidv7(), userId: id, accountId: id, providerId: "credential", password: passwordHash,
    });
    return { id };
}

export async function setupAdministrator(db: Database, input: z.infer<typeof setupSchema>) {
    return db.transaction(async (tx) => {
        await lockDirectory(tx);
        if (await hasUsers(tx)) throw new DomainError("This Hub is already set up. Sign in to continue.", 409);
        return insertCredential(tx, { ...input, role: "administrator" }, await hashPassword(input.password));
    });
}

export async function createUser(db: Database, actorId: string, input: z.infer<typeof createUserSchema>) {
    const hash = await hashPassword(input.password);
    return db.transaction(async (tx) => {
        await lockDirectory(tx, actorId);
        await checkEmail(tx, input.email);
        return insertCredential(tx, input, hash);
    });
}

export async function changeUser(db: Database, actorId: string, id: string, role: Role | "remove") {
    if (id === actorId) throw new DomainError("You cannot remove your own access.", 409);
    return db.transaction(async (tx) => {
        await lockDirectory(tx, actorId);
        const [target] = await tx.select({ role: user.role }).from(user).where(eq(user.id, id));
        if (!target) throw new NotFoundError("User not found.");
        if (role === "remove") {
            await tx.delete(user).where(eq(user.id, id));
        } else if (role !== target.role) {
            await tx.update(user).set({ role, updatedAt: new Date() }).where(eq(user.id, id));
            await tx.delete(session).where(eq(session.userId, id));
            if (role === "user") await tx.delete(invitations).where(eq(invitations.invitedBy, id));
        }
        return { success: true };
    });
}

/** Recovers an account whose owner lost their authenticator: afterwards only the password is needed. */
export async function resetSignInSecurity(db: Database, actorId: string, id: string) {
    if (id === actorId) throw new DomainError("Manage your own sign-in security from your account page.", 409);
    return db.transaction(async (tx) => {
        await lockDirectory(tx, actorId);
        const updated = await tx.update(user).set({ twoFactorEnabled: false, updatedAt: new Date() })
            .where(eq(user.id, id)).returning({ id: user.id });
        if (updated.length === 0) throw new NotFoundError("User not found.");
        await tx.delete(twoFactor).where(eq(twoFactor.userId, id));
        await tx.delete(passkey).where(eq(passkey.userId, id));
        await tx.delete(session).where(eq(session.userId, id));
        // Unfinished two-factor sign-ins and trusted devices store the user ID as their value.
        await tx.delete(verification).where(eq(verification.value, id));
        return { success: true };
    });
}

export async function inviteUser(db: Database, actorId: string, input: z.infer<typeof inviteUserSchema>) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = await hashToken(token);
    return db.transaction(async (tx) => {
        await lockDirectory(tx, actorId);
        await checkEmail(tx, input.email);
        const expiresAt = new Date(Date.now() + invitationLifetime);
        await tx.insert(invitations).values({ ...input, tokenHash, invitedBy: actorId, expiresAt });
        return { token, expiresAt: expiresAt.getTime() };
    });
}

export async function revokeInvitation(db: Database, actorId: string, id: string) {
    return db.transaction(async (tx) => {
        await lockDirectory(tx, actorId);
        await tx.delete(invitations).where(eq(invitations.id, id));
        return { success: true };
    });
}

const invalidInvitation = () => new DomainError("This invitation has expired or was revoked. Ask for a new link.", 410);

export async function previewInvitation(db: Database, token: string) {
    const [entry] = await db.select({ email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt })
        .from(invitations).where(eq(invitations.tokenHash, await hashToken(token)));
    if (!entry || entry.expiresAt.getTime() <= Date.now()) throw invalidInvitation();
    return { email: entry.email, role: entry.role };
}

export async function acceptInvitation(db: Database, input: z.infer<typeof acceptInvitationSchema>) {
    // Check before doing expensive password work. The conditional delete below is authoritative.
    await previewInvitation(db, input.token);
    const hash = await hashPassword(input.password);
    const tokenHash = await hashToken(input.token);
    return db.transaction(async (tx) => {
        await lockDirectory(tx);
        const [entry] = await tx.delete(invitations).where(and(
            eq(invitations.tokenHash, tokenHash), gt(invitations.expiresAt, new Date()),
        )).returning();
        if (!entry) throw invalidInvitation();
        await insertCredential(tx, { name: input.name, email: entry.email, role: entry.role }, hash);
        return { email: entry.email };
    });
}
