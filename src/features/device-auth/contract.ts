import { z } from "zod";

export const createEnrollmentTokenSchema = z.object({
    name: z.string().optional(),
    // -1 = unlimited
    remainingUses: z.number().int(),
    expiresAt: z.number().optional(),
});

export const paginationQuerySchema = z.object({
    cursor: z.string().optional(),
    numItems: z.coerce.number().int().positive().max(500),
});

export const enrollmentRequestParams = z.object({ id: z.uuidv4() });
export const startEnrollmentSchema = z.object({
    name: z.string().trim().min(1).max(255).regex(/^[^\p{Cc}\p{Cf}]+$/u),
});

export const enrollmentDecisionSchema = z.discriminatedUnion("decision", [
    z.object({
        decision: z.literal("approve"),
        code: z.string().max(20).transform((value) => value.replace(/[-\s]/g, "").toUpperCase())
            .pipe(z.string().regex(/^[A-Z]{8}$/, "Enter the eight letters from your computer.")),
    }),
    z.object({ decision: z.literal("deny") }),
]);
export type EnrollmentDecision = z.input<typeof enrollmentDecisionSchema>;
