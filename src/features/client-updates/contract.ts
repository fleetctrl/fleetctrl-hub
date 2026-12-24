import { z } from "zod";

export const versionSchema = z
    .string()
    .trim()
    .transform((v) => v.replace(/^v/i, ""))
    .pipe(
        z
            .string()
            .regex(
                /^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){2,3}(-(alpha|beta|rc)(\.(0|[1-9]\d{0,3}))?)?$/,
                "Expected 2.5.3 or 2.5.3-rc.1",
            )
            .refine(
                (v) =>
                    v
                        .split(".")
                        .slice(0, 2)
                        .every((n) => Number(n) <= 255),
                "Major and minor must be at most 255",
            ),
    );

export const startSchema = z.object({
    updateId: z.string(),
    groupId: z.string(),
    dynamic: z.boolean(),
    automatic: z.boolean(),
});
export const actionSchema = z.object({
    id: z.string(),
    wave: z.number().int(),
    action: z.enum(["pause", "resume", "advance", "stop"]),
});
export const reportSchema = z.object({
    id: z.string().max(128),
    status: z.enum(["downloading", "installing", "failed", "installed"]),
    message: z.string().max(512).optional(),
    retryAt: z.number().int().min(0).max(8640000000000000).optional(),
});
export const createClientUpdateSchema = z.object({
    version: versionSchema,
    storageId: z.string(),
    hash: z.string().optional(),
    byte_size: z.number().optional(),
    file_name: z.string().optional(),
    mime_type: z.string().optional(),
    notes: z.string().optional(),
});

export const paginationQuerySchema = z.object({
    cursor: z.string().optional(),
    numItems: z.coerce.number().int().positive().max(500),
});

export const automationSchema = z.discriminatedUnion("enabled", [
    z.object({ enabled: z.literal(false) }),
    z.object({ enabled: z.literal(true), groupId: z.string().min(1), dynamic: z.boolean() }),
]);
