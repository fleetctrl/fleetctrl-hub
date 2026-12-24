CREATE TABLE "client_update_reports" (
	"update_id" text NOT NULL,
	"computer_id" text NOT NULL,
	"status" text NOT NULL,
	"message" text,
	"retry_at" timestamp (3) with time zone,
	"reported_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_update_reports_update_id_computer_id_pk" PRIMARY KEY("update_id","computer_id")
);
--> statement-breakpoint
CREATE TABLE "client_rollouts" (
	"id" text PRIMARY KEY NOT NULL,
	"slot" integer DEFAULT 1 NOT NULL,
	"update_id" text NOT NULL,
	"wave" integer DEFAULT 0 NOT NULL,
	"since" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"automatic" boolean NOT NULL,
	CONSTRAINT "client_rollouts_slot_unique" UNIQUE("slot")
);
--> statement-breakpoint
CREATE TABLE "client_rollout_targets" (
	"computer_id" text PRIMARY KEY NOT NULL,
	"rollout_id" text NOT NULL,
	"wave" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_update_reports" ADD CONSTRAINT "client_update_reports_update_id_client_updates_id_fk" FOREIGN KEY ("update_id") REFERENCES "public"."client_updates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_update_reports" ADD CONSTRAINT "client_update_reports_computer_id_computers_id_fk" FOREIGN KEY ("computer_id") REFERENCES "public"."computers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_rollouts" ADD CONSTRAINT "client_rollouts_update_id_client_updates_id_fk" FOREIGN KEY ("update_id") REFERENCES "public"."client_updates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_rollout_targets" ADD CONSTRAINT "client_rollout_targets_computer_id_computers_id_fk" FOREIGN KEY ("computer_id") REFERENCES "public"."computers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_rollout_targets" ADD CONSTRAINT "client_rollout_targets_rollout_id_client_rollouts_id_fk" FOREIGN KEY ("rollout_id") REFERENCES "public"."client_rollouts"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER "client_rollouts_changed" AFTER INSERT OR UPDATE OR DELETE ON "client_rollouts"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('client-progress');

--> statement-breakpoint
CREATE TRIGGER "client_update_reports_changed" AFTER INSERT OR UPDATE OR DELETE ON "client_update_reports"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('client-progress');

--> statement-breakpoint
CREATE TRIGGER "client_rollout_targets_changed" AFTER INSERT OR UPDATE OR DELETE ON "client_rollout_targets"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('client-progress');
