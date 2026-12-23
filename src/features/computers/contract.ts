import { z } from "zod";

const byteCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const hardwareSchema = z.object({
    cpu_name: z.string().min(1).max(1024),
    cpu_cores: z.number().int().positive(),
    cpu_logical_processors: z.number().int().positive(),
    ram_bytes: byteCount.positive(),
    system_drive: z.string().regex(/^[A-Za-z]:$/),
    system_drive_total_bytes: byteCount.positive(),
    system_drive_free_bytes: byteCount,
}).refine((hardware) => hardware.system_drive_free_bytes <= hardware.system_drive_total_bytes,
    { message: "Free space exceeds drive capacity" });

export type Hardware = z.infer<typeof hardwareSchema>;

/** Adapter that receives wake-up packets and the local network it belongs to. */
export const networkSchema = z.object({
    mac: z.string().regex(/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/),
    /** Network address with prefix length, such as `192.168.1.0/24`. */
    subnet: z.cidrv4(),
    /** Tells apart sites that use the same private subnet. */
    gateway_mac: z.string().regex(/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/).optional(),
});

/** Body of `PATCH /computer/hardware-sync` (and the legacy `/computer/rustdesk-sync`). */
export const inventorySchema = z.object({
    name: z.string().optional(),
    rustdesk_id: z.union([z.number(), z.string()]).optional(),
    ip: z.string().optional(),
    os: z.string().optional(),
    os_version: z.string().optional(),
    login_user: z.string().optional(),
    intune_id: z.string().optional(),
    client_version: z.string().optional(),
    hardware: hardwareSchema.optional(),
    network: networkSchema.optional(),
});

export type Inventory = z.infer<typeof inventorySchema>;

export const computerSortFieldSchema = z.enum(["name", "os"]);

export const listComputersQuerySchema = z.object({
    filter: z.string().optional(),
    sortField: z.string().optional(),
    sortDesc: z.enum(["true", "false"]).optional(),
    cursor: z.string().optional(),
    numItems: z.coerce.number().int().positive().max(500),
});

/** One entry of the `presence` SSE event, times in epoch ms. */
export const presenceUpdateSchema = z.object({
    id: z.string(),
    lastConnection: z.number(),
    disconnectedAt: z.number().optional(),
});

export const presenceEventSchema = z.array(presenceUpdateSchema);

export type PresenceUpdate = z.infer<typeof presenceUpdateSchema>;

export const PRESENCE_CHANNEL = "computer_presence";

/** A computer counts as online when it was seen within this window: the one-minute heartbeat plus slack for a slow request. */
export const ONLINE_WINDOW = 75 * 1000;

/** Last check-in and last lost event stream of a computer. Both only move forward. */
export type Presence = { lastConnection?: number; disconnectedAt?: number };

/** A lost event stream ends the window early, until the computer checks in again. */
export function isOnline({ lastConnection, disconnectedAt }: Presence, now: number) {
    return lastConnection !== undefined
        && now - lastConnection < ONLINE_WINDOW
        && (disconnectedAt === undefined || disconnectedAt < lastConnection);
}

function newest(a: number | undefined, b: number | undefined) {
    return a === undefined || b === undefined ? a ?? b : Math.max(a, b);
}

export function mergePresence(a: Presence | undefined, b: Presence | undefined): Presence {
    return {
        lastConnection: newest(a?.lastConnection, b?.lastConnection),
        disconnectedAt: newest(a?.disconnectedAt, b?.disconnectedAt),
    };
}
