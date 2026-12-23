import { z } from "zod";

export const roles = ["user", "administrator"] as const;
export type Role = typeof roles[number];

const email = z.email().max(254).toLowerCase();
const name = z.string().trim().min(1).max(128);
const password = z.string().min(8).max(128);
export const changeRoleSchema = z.object({ role: z.enum(roles) });
export const inviteUserSchema = changeRoleSchema.extend({ email });
export const setupSchema = z.object({ name, email, password });
export const createUserSchema = setupSchema.extend(changeRoleSchema.shape);
export const invitationTokenSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const acceptInvitationSchema = invitationTokenSchema.extend({ name, password });
