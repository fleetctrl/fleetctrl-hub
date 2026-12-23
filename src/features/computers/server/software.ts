import { sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { queryRows } from "@/server/db/raw";
import type { Details } from "../contract";
import { computerDetails, computers } from "./schema";

type Application = NonNullable<Details["applications"]>[number];

/** A dotted version in an application name, with the dash, space or "v" in front of it. */
const VERSION_IN_NAME = String.raw`\s*[-–]?\s*\m(version\s+|v)?\d+(\.\d+)+\M`;
const EMPTY_PARENTHESES = String.raw`\s*\(\s*\)`;

/**
 * Every reported application of every computer. Many applications put their version in the name, so
 * `name` leaves it out and `key` identifies the application across versions.
 */
const installed = sql`
    select named.*, lower(named.name) as key
    from (
        select
            ${computerDetails.computerId} as computer_id,
            app,
            coalesce(nullif(btrim(regexp_replace(
                regexp_replace(app->>'name', ${VERSION_IN_NAME}, '', 'gi'),
                ${EMPTY_PARENTHESES}, '', 'g'
            )), ''), app->>'name') as name
        from ${computerDetails}
        cross join lateral jsonb_array_elements(coalesce(${computerDetails.data}->'applications', '[]')) as app
    ) as named`;

const { compare } = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Newest version first, unknown versions last. */
function compareVersions(a: { version?: string }, b: { version?: string }) {
    return compare(b.version ?? "", a.version ?? "");
}

export type SoftwareItem = {
    key: string;
    name: string;
    publisher?: string;
    /** Computers with any version. One computer can have several versions. */
    computers: number;
    versions: { version?: string; computers: number }[];
};

/** Applications installed across the fleet with the number of computers per version. */
export async function listSoftware(db: Database): Promise<SoftwareItem[]> {
    const rows = await queryRows<{
        key: string;
        name: string;
        publisher: string | null;
        version: string | null;
        is_total: boolean;
        computers: number;
    }>(db, sql`
        with installed as (${installed})
        select
            key,
            mode() within group (order by name) as name,
            mode() within group (order by app->>'publisher') as publisher,
            app->>'version' as version,
            grouping(app->>'version') = 1 as is_total,
            count(distinct computer_id)::int as computers
        from installed
        group by grouping sets ((key), (key, app->>'version'))`);

    const items = new Map<string, SoftwareItem>();
    for (const row of rows) {
        if (!row.is_total) continue;
        items.set(row.key, {
            key: row.key,
            name: row.name,
            publisher: row.publisher ?? undefined,
            computers: row.computers,
            versions: [],
        });
    }
    for (const row of rows) {
        if (!row.is_total) {
            items.get(row.key)?.versions.push({ version: row.version ?? undefined, computers: row.computers });
        }
    }
    for (const item of items.values()) item.versions.sort(compareVersions);
    return [...items.values()].sort((a, b) => compare(a.name, b.name));
}

/** Computers that have an application, by computer name. */
export async function listSoftwareInstallations(db: Database, key: string) {
    const rows = await queryRows<{
        computer_id: string;
        computer_name: string;
        login_user: string | null;
        app: Application;
    }>(db, sql`
        with installed as (${installed})
        select
            installed.computer_id,
            ${computers.name} as computer_name,
            ${computers.loginUser} as login_user,
            installed.app
        from installed
        join ${computers} on ${computers.id} = installed.computer_id
        where installed.key = ${key}`);

    return rows
        .map(({ app, ...row }) => ({
            computerId: row.computer_id,
            computerName: row.computer_name,
            loginUser: row.login_user ?? undefined,
            version: app.version,
            installedOn: app.installed_on,
            architecture: app.architecture,
            scope: app.scope,
        }))
        .sort((a, b) => compare(a.computerName, b.computerName) || compareVersions(a, b));
}
