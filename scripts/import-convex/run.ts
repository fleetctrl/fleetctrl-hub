import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { refreshAllDynamicGroups } from "@/features/groups/server";
import { evaluateRule } from "@/features/groups/server/rules";
import type { Database } from "@/server/db/client";
import { queryRows } from "@/server/db/raw";
import * as schema from "@/server/db/schema";
import type { ObjectStorage } from "@/server/storage/s3";
import { CONVEX_TABLES, documentsPath, type ConvexTable } from "./convex-docs";
import { planImport, type DroppedDocument, type ImportPlan, type ImportRows, type Resolution, type Snapshot, type UnknownTable } from "./plan";
import { ConvexExport, type InvalidDocument } from "./zip";

const BATCH_SIZE = 1000;

/** Insert order: parents before children. */
const TABLES: { key: keyof ImportRows; table: PgTable; source: ConvexTable[] }[] = [
    { key: "files", table: schema.files, source: ["_storage"] },
    { key: "user", table: schema.user, source: ["user"] },
    { key: "account", table: schema.account, source: ["account"] },
    { key: "computers", table: schema.computers, source: ["computers"] },
    { key: "enrollmentTokens", table: schema.enrollmentTokens, source: ["enrollment_tokens"] },
    { key: "refreshTokens", table: schema.refreshTokens, source: ["refresh_tokens"] },
    { key: "tasks", table: schema.tasks, source: ["tasks"] },
    { key: "computerGroups", table: schema.computerGroups, source: ["computer_groups"] },
    { key: "computerGroupMembers", table: schema.computerGroupMembers, source: ["computer_group_members"] },
    { key: "dynamicComputerGroups", table: schema.dynamicComputerGroups, source: ["dynamic_computer_groups"] },
    { key: "apps", table: schema.apps, source: ["apps"] },
    { key: "releases", table: schema.releases, source: ["releases"] },
    { key: "win32Releases", table: schema.win32Releases, source: ["win32_releases"] },
    { key: "wingetReleases", table: schema.wingetReleases, source: ["winget_releases"] },
    { key: "detectionRules", table: schema.detectionRules, source: ["detection_rules"] },
    { key: "releaseRequirements", table: schema.releaseRequirements, source: ["release_requirements"] },
    { key: "releaseScripts", table: schema.releaseScripts, source: ["release_scripts"] },
    { key: "computerGroupReleases", table: schema.computerGroupReleases, source: ["computer_group_releases"] },
    { key: "dynamicGroupReleases", table: schema.dynamicGroupReleases, source: ["dynamic_group_releases"] },
    { key: "computerAppsInstalls", table: schema.computerAppsInstalls, source: ["computer_apps_installs"] },
    { key: "clientUpdates", table: schema.clientUpdates, source: ["client_updates"] },
];

const DYNAMIC_MEMBERS_PATH = "dynamic_group_members/documents.jsonl";

/** Tables that are deliberately not imported (plan §10): admins sign in again, memberships are recomputed. */
const SKIPPED_TABLES = {
    session: "_components/betterAuth/session/documents.jsonl",
    verification: "_components/betterAuth/verification/documents.jsonl",
    jwks: "_components/betterAuth/jwks/documents.jsonl",
    dynamic_group_members: DYNAMIC_MEMBERS_PATH,
};

/** Convex bookkeeping: table lists, finished migrations and counters that v3 computes with SQL. */
const INTERNAL_TABLES = [
    /^(?:_components\/[^/]+\/)?_tables\//,
    /^_components\/(?:migrations|computerAggregate|installStatusAggregate)\//,
];

type MembershipChange = { group: string; computer: string };

export type ImportMode = "check" | "dry-run" | "files-only" | "import";

export type ImportReport = {
    zip: string;
    mode: ImportMode;
    startedAt: string;
    finishedAt?: string;
    preflight: { migrationsApplied: boolean; targetEmpty: boolean; nonEmptyTables: string[] };
    tables: { [table: string]: { source: number; imported: number; dropped: number } };
    skipped: { [table: string]: number };
    files: { referenced: number; bytes: number; copied: number; alreadyPresent: number; skippedUnreferenced: number };
    dropped: DroppedDocument[];
    resolutions: Resolution[];
    blocking: Resolution[];
    /** Dynamic group memberships that differ from the ones v2 last computed. */
    membershipChanges: { gained: MembershipChange[]; lost: MembershipChange[] };
    membershipRefresh?: { groups: number; added: number; removed: number };
    verified?: boolean;
};

export class ImportBlockedError extends Error {}

async function preflight(db: Database, migrationsFolder: string) {
    const journal = JSON.parse(await readFile(path.join(migrationsFolder, "meta", "_journal.json"), "utf8")) as { entries: unknown[] };
    let applied = 0;
    try {
        const [row] = await queryRows<{ applied: number }>(db, sql`select count(*)::int as applied from drizzle.__drizzle_migrations`);
        applied = row?.applied ?? 0;
    } catch {
        applied = 0;
    }
    const migrationsApplied = applied === journal.entries.length;
    const nonEmptyTables: string[] = [];
    if (migrationsApplied) {
        for (const { key, table } of TABLES) {
            const rows = await db.select({ one: sql`1` }).from(table).limit(1);
            if (rows.length > 0) nonEmptyTables.push(key);
        }
    }
    return { migrationsApplied, targetEmpty: migrationsApplied && nonEmptyTables.length === 0, nonEmptyTables };
}

/** Non-empty tables of the export that are neither imported nor deliberately left out. */
async function findUnknownTables(exported: ConvexExport): Promise<UnknownTable[]> {
    const known = new Set([...CONVEX_TABLES.map(documentsPath), ...Object.values(SKIPPED_TABLES)]);
    const unknown: UnknownTable[] = [];
    for (const tablePath of exported.tablePaths()) {
        if (known.has(tablePath) || INTERNAL_TABLES.some((pattern) => pattern.test(tablePath))) continue;
        const documents = await exported.countDocuments(tablePath);
        if (documents > 0) unknown.push({ table: path.posix.dirname(tablePath), documents });
    }
    return unknown;
}

/** Memberships are recomputed, not imported. A difference means a computer gains or loses assigned apps. */
async function compareMemberships(exported: ConvexExport, rows: ImportRows, now: number) {
    const members = await exported.readDocuments(DYNAMIC_MEMBERS_PATH, z.object({ group_id: z.string(), computer_id: z.string() }));
    const before = new Set(members.map((member) => `${member.group_id}/${member.computer_id}`));
    const gained: MembershipChange[] = [];
    const lost: MembershipChange[] = [];
    for (const group of rows.dynamicComputerGroups) {
        for (const computer of rows.computers) {
            const isMember = evaluateRule(group.ruleExpression, {
                id: computer.id ?? "",
                name: computer.name,
                os: computer.os ?? null,
                osVersion: computer.osVersion ?? null,
                ip: computer.ip ?? null,
                loginUser: computer.loginUser ?? null,
                intuneId: computer.intuneId ?? null,
                clientVersion: computer.clientVersion ?? null,
                createdAt: computer.createdAt?.getTime() ?? now,
            }, now);
            if (isMember === before.has(`${group.id}/${computer.id}`)) continue;
            (isMember ? gained : lost).push({ group: group.displayName, computer: computer.name });
        }
    }
    return { gained, lost };
}

async function copyFiles(exported: ConvexExport, storage: ObjectStorage, plan: ImportPlan, report: ImportReport) {
    await storage.ensureBucket();
    for (const file of plan.rows.files) {
        // Files are immutable: an object that is already there with the right size was pre-copied.
        const existing = await storage.head(file.objectKey);
        if (existing?.size === file.size) {
            report.files.alreadyPresent++;
            continue;
        }
        const source = await exported.openFile(file.id ?? "");
        const body = new PassThrough();
        source.on("error", (error) => body.destroy(error));
        source.pipe(body);
        await storage.put(file.objectKey, body, file.contentType ?? undefined);
        report.files.copied++;
    }
}

/** Reads every file back from the bucket. A wrong object is deleted, so that a retry copies it again. */
async function verifyFiles(storage: ObjectStorage, plan: ImportPlan) {
    for (const file of plan.rows.files) {
        const object = await storage.get(file.objectKey);
        if (!object) throw new Error(`File ${file.id} (${file.originalName}) is missing from the bucket after the copy`);
        const hash = createHash("sha256");
        let size = 0;
        for await (const chunk of object.body) {
            hash.update(chunk);
            size += chunk.length;
        }
        const sha256 = hash.digest("hex");
        if (size !== file.size || sha256 !== file.sha256) {
            await storage.delete(file.objectKey);
            throw new Error(`File ${file.id} (${file.originalName}) does not match its _storage metadata (size ${size}/${file.size}, sha256 ${sha256}/${file.sha256})`);
        }
    }
}

async function insertRows(tx: Database, plan: ImportPlan) {
    for (const { key, table } of TABLES) {
        const rows = plan.rows[key];
        for (let index = 0; index < rows.length; index += BATCH_SIZE) {
            try {
                await tx.insert(table).values(rows.slice(index, index + BATCH_SIZE));
            } catch (error) {
                // The query error itself lists every parameter, password hashes included.
                const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
                const detail = cause instanceof Error && "detail" in cause ? ` (${cause.detail})` : "";
                throw new Error(`Inserting ${key} failed: ${cause instanceof Error ? cause.message : cause}${detail}`);
            }
        }
    }
}

const rowKey = (row: object) =>
    "id" in row ? String(row.id) : "groupId" in row && "computerId" in row ? `${row.groupId}/${row.computerId}` : "";

/** Reads every table back and compares each field with the plan; throws, which rolls the import back. */
async function verifyRows(tx: Database, plan: ImportPlan) {
    for (const { key, table } of TABLES) {
        const stored = new Map((await tx.select().from(table)).map((row) => [rowKey(row), new Map(Object.entries(row))]));
        const expected = plan.rows[key];
        if (stored.size !== expected.length) {
            throw new Error(`Verification of ${key} failed: expected ${expected.length} rows, found ${stored.size}`);
        }
        for (const row of expected) {
            const actual = stored.get(rowKey(row));
            const different = Object.entries(row).filter(([field, value]) => !isDeepStrictEqual(actual?.get(field), value));
            if (different.length > 0) {
                throw new Error(`Verification of ${key} ${rowKey(row)} failed: ${different.map(([field]) => field).join(", ")} differ`);
            }
        }
    }
}

/**
 * The importer (plan §10): the one tool allowed to write every feature's tables. Convex data is
 * only read; re-running means dropping the database and starting again (it never merges).
 */
export async function runImport(
    deps: { db: Database; storage: ObjectStorage; migrationsFolder: string },
    options: { zipPath: string; mode: ImportMode; autoResolve: boolean; now?: number },
): Promise<ImportReport> {
    const exported = await ConvexExport.open(options.zipPath);
    try {
        const startedAt = new Date().toISOString();
        const invalid: InvalidDocument[] = [];
        const snapshot = Object.fromEntries(await Promise.all(CONVEX_TABLES.map(async (table) => {
            const result = await exported.readTable(table);
            invalid.push(...result.invalid);
            return [table, result.docs] as const;
        }))) as Snapshot;

        const now = options.now ?? Date.now();
        const plan = planImport(snapshot, {
            now,
            autoResolve: options.autoResolve,
            hasFile: (storageId) => exported.hasFile(storageId),
            invalid,
            unknownTables: await findUnknownTables(exported),
        });

        const droppedBy = (tables: ConvexTable[]) => plan.dropped.filter((doc) => tables.includes(doc.table as ConvexTable)).length;
        const report: ImportReport = {
            zip: options.zipPath,
            mode: options.mode,
            startedAt,
            preflight: { migrationsApplied: false, targetEmpty: false, nonEmptyTables: [] },
            tables: Object.fromEntries(TABLES.map(({ key, source }) => [key, {
                source: source.reduce((total, table) => total + snapshot[table].length + invalid.filter((doc) => doc.table === table).length, 0),
                imported: plan.rows[key].length,
                dropped: key === "files" ? 0 : droppedBy(source),
            }])),
            skipped: Object.fromEntries(await Promise.all(Object.entries(SKIPPED_TABLES).map(async ([table, file]) =>
                [table, await exported.countDocuments(file)] as const))),
            files: {
                referenced: plan.rows.files.length,
                bytes: plan.rows.files.reduce((total, file) => total + file.size, 0),
                copied: 0,
                alreadyPresent: 0,
                skippedUnreferenced: plan.skippedUnreferencedFiles,
            },
            dropped: plan.dropped,
            resolutions: plan.resolutions,
            blocking: plan.blocking,
            membershipChanges: await compareMemberships(exported, plan.rows, now),
        };

        if (options.mode === "check") {
            return { ...report, finishedAt: new Date().toISOString() };
        }
        if (options.mode === "files-only") {
            await copyFiles(exported, deps.storage, plan, report);
            await verifyFiles(deps.storage, plan);
            return { ...report, finishedAt: new Date().toISOString() };
        }

        report.preflight = await preflight(deps.db, deps.migrationsFolder);
        if (options.mode === "dry-run") {
            return { ...report, finishedAt: new Date().toISOString() };
        }

        if (!report.preflight.migrationsApplied) throw new Error("Migrations are not applied to the target database (run docker compose run --rm fleetctrl node dist/api/migrate.js first)");
        if (!report.preflight.targetEmpty) {
            throw new Error(`The target database is not empty (${report.preflight.nonEmptyTables.join(", ")}); the importer never merges`);
        }
        if (plan.blocking.length > 0 && !options.autoResolve) {
            throw new ImportBlockedError(`${plan.blocking.length} conflicts need a decision; review the dry-run report or pass --auto-resolve`);
        }

        await copyFiles(exported, deps.storage, plan, report);
        await verifyFiles(deps.storage, plan);
        report.membershipRefresh = await deps.db.transaction(async (tx) => {
            await insertRows(tx, plan);
            await verifyRows(tx, plan);
            // Dynamic membership is not imported; the groups feature recomputes it (authoritative).
            return refreshAllDynamicGroups(tx);
        });
        report.verified = true;
        return { ...report, finishedAt: new Date().toISOString() };
    } finally {
        exported.close();
    }
}
