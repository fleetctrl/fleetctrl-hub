CREATE TABLE "enrollment_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"jkt" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts_left" integer DEFAULT 5 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" text,
	"computer_id" text,
	"expires_at" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "enrollment_requests" ADD CONSTRAINT "enrollment_requests_computer_id_computers_id_fk" FOREIGN KEY ("computer_id") REFERENCES "public"."computers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrollment_requests_expiry_idx" ON "enrollment_requests" USING btree ("expires_at");