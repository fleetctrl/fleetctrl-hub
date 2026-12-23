ALTER TYPE "public"."task_type" ADD VALUE 'WAKE';--> statement-breakpoint
CREATE TABLE "wake_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"computer_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "mac" text;--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "subnet" text;--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "gateway_mac" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "wake_request_id" text;--> statement-breakpoint
ALTER TABLE "wake_requests" ADD CONSTRAINT "wake_requests_computer_id_computers_id_fk" FOREIGN KEY ("computer_id") REFERENCES "public"."computers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wake_requests_computer_idx" ON "wake_requests" USING btree ("computer_id","created_at");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_wake_request_id_wake_requests_id_fk" FOREIGN KEY ("wake_request_id") REFERENCES "public"."wake_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_wake_request_idx" ON "tasks" USING btree ("wake_request_id");