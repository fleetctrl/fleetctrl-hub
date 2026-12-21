import { randomInt } from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import { findComputerByJkt } from "@/features/computers/server";
import type { Database } from "@/server/db/client";
import type { AppDeps } from "@/server/deps";
import { DomainError } from "@/server/http/errors";
import { hashToken } from "@/server/security/jwt";
import type { EnrollmentDecision } from "../contract";
import { enrollmentRequests } from "./schema";
import { DeviceAuthError, openEnrollmentSession } from "./service";

const CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
const LIFETIME_MS = 10 * 60 * 1000;

export async function startEnrollmentRequest(db: Database, name: string, jkt: string) {
    if (await findComputerByJkt(db, jkt)) throw new DeviceAuthError("Device key is already enrolled");

    const id = crypto.randomUUID();
    const code = Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    const expiresAt = new Date(Date.now() + LIFETIME_MS);
    await db.insert(enrollmentRequests).values({ id, name, jkt, expiresAt, codeHash: await hashToken(code) });
    return { id, code: code.slice(0, 4) + "-" + code.slice(4), expiresAt };
}

export async function getEnrollmentRequest(db: Database, id: string) {
    const [request] = await db.select().from(enrollmentRequests).where(eq(enrollmentRequests.id, id));
    if (!request || request.expiresAt.getTime() <= Date.now()) throw new DomainError("Request expired or unavailable.", 410);
    return { name: request.name, status: request.status, expiresAt: request.expiresAt.getTime() };
}

export async function decideEnrollmentRequest(db: Database, id: string, userId: string, decision: EnrollmentDecision) {
    const codeHash = decision.decision === "approve" ? await hashToken(decision.code) : null;
    const result = await db.transaction(async (tx) => {
        const where = eq(enrollmentRequests.id, id);
        const [request] = await tx.select().from(enrollmentRequests).where(where).for("update");
        if (!request || request.expiresAt.getTime() <= Date.now()) throw new DomainError("Request expired or unavailable.", 410);
        if (request.status !== "pending") throw new DomainError("This request has already been handled.", 409);

        if (codeHash && codeHash !== request.codeHash) {
            const attemptsLeft = request.attemptsLeft - 1;
            await tx.update(enrollmentRequests).set({
                attemptsLeft,
                status: attemptsLeft ? "pending" : "denied",
            }).where(where);
            return { attemptsLeft };
        }

        const status = decision.decision === "approve" ? "approved" : "denied";
        await tx.update(enrollmentRequests).set({ status, decidedBy: userId }).where(where);
        return { status } as const;
    });

    // Commit the failed attempt before returning an error.
    if (result.attemptsLeft !== undefined) {
        throw new DomainError(result.attemptsLeft
            ? "Code does not match. Check the code on your computer."
            : "Too many incorrect codes. Start enrollment again.", result.attemptsLeft ? 400 : 403);
    }
    return { status: result.status };
}

export async function pollEnrollmentRequest(deps: Pick<AppDeps, "db" | "tokens">, id: string, jkt: string) {
    return deps.db.transaction(async (tx) => {
        const where = and(eq(enrollmentRequests.id, id), eq(enrollmentRequests.jkt, jkt));
        const [request] = await tx.select().from(enrollmentRequests).where(where).for("update");
        if (!request || request.expiresAt.getTime() <= Date.now()) return { status: "gone" } as const;
        if (request.status === "completed") {
            if (!request.computerId) return { status: "gone" } as const;
            // A lost 201 can be recovered with /token/recover, without minting a second session.
            return { status: "completed", deviceId: request.computerId } as const;
        }
        if (request.status !== "approved") return { status: request.status } as const;

        const session = await openEnrollmentSession(tx, deps.tokens, { name: request.name, jkt });
        await tx.update(enrollmentRequests).set({ status: "completed", computerId: session.device_id }).where(where);
        return { status: "enrolled", session } as const;
    });
}

export async function cleanupEnrollmentRequests(tx: Database, now = new Date()) {
    await tx.delete(enrollmentRequests).where(lte(enrollmentRequests.expiresAt, now));
}
