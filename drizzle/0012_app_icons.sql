ALTER TABLE "apps" ADD COLUMN "icon_file_id" text;--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_icon_file_id_files_id_fk" FOREIGN KEY ("icon_file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apps_icon_file_idx" ON "apps" USING btree ("icon_file_id");