ALTER TYPE "public"."task_type" ADD VALUE 'SYNC';--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "connection_id" text;--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "disconnected_at" timestamp (3) with time zone;