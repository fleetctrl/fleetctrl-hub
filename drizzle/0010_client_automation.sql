CREATE TABLE "client_update_automation" (
	"slot" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"static_id" text,
	"dynamic_id" text,
	"run_id" text,
	"checked_at" timestamp (3) with time zone,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "client_rollouts" ADD COLUMN "managed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "client_update_automation" ADD CONSTRAINT "client_update_automation_static_id_computer_groups_id_fk" FOREIGN KEY ("static_id") REFERENCES "public"."computer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_update_automation" ADD CONSTRAINT "client_update_automation_dynamic_id_dynamic_computer_groups_id_fk" FOREIGN KEY ("dynamic_id") REFERENCES "public"."dynamic_computer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_update_automation" ADD CONSTRAINT "client_update_automation_run_id_client_rollouts_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."client_rollouts"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER "client_automation_changed" AFTER INSERT OR UPDATE OR DELETE ON "client_update_automation"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('client-updates');
