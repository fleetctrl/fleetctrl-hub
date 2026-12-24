-- Announces committed changes of data shown in the dashboard, whoever made them (administrators,
-- devices, jobs, cascades). The payload names the topic, see src/server/changes.ts.
-- Postgres delivers on commit and merges equal payloads of one transaction.
CREATE FUNCTION "notify_dashboard_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	PERFORM pg_notify('dashboard_changes', TG_ARGV[0]);
	RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "notify_dashboard_inventory"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	PERFORM pg_notify('dashboard_changes', 'computer:' || NEW.id);
	RETURN NULL;
END;
$$;
--> statement-breakpoint
-- Heartbeats update computers every minute and have their own channel, so only listed columns count.
CREATE TRIGGER "computers_changed" AFTER INSERT OR DELETE ON "computers"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('computers');
--> statement-breakpoint
CREATE TRIGGER "computers_updated" AFTER UPDATE ON "computers"
FOR EACH ROW WHEN ((OLD.name, OLD.rustdesk_id, OLD.ip, OLD.os, OLD.os_version, OLD.login_user, OLD.client_version, OLD.intune_id)
	IS DISTINCT FROM (NEW.name, NEW.rustdesk_id, NEW.ip, NEW.os, NEW.os_version, NEW.login_user, NEW.client_version, NEW.intune_id))
EXECUTE FUNCTION "notify_dashboard_change"('computers');
--> statement-breakpoint
-- Hourly inventory concerns only the detail of its computer.
CREATE TRIGGER "computers_inventoried" AFTER UPDATE ON "computers"
FOR EACH ROW WHEN (OLD.last_inventory_at IS DISTINCT FROM NEW.last_inventory_at)
EXECUTE FUNCTION "notify_dashboard_inventory"();
--> statement-breakpoint
CREATE TRIGGER "computer_details_inserted" AFTER INSERT ON "computer_details"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('software');
--> statement-breakpoint
CREATE TRIGGER "computer_details_updated" AFTER UPDATE ON "computer_details"
FOR EACH ROW WHEN (OLD.data -> 'applications' IS DISTINCT FROM NEW.data -> 'applications')
EXECUTE FUNCTION "notify_dashboard_change"('software');
--> statement-breakpoint
CREATE TRIGGER "computer_groups_changed" AFTER INSERT OR DELETE ON "computer_groups"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "computer_groups_updated" AFTER UPDATE ON "computer_groups"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "computer_group_members_changed" AFTER INSERT OR DELETE ON "computer_group_members"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "computer_group_members_updated" AFTER UPDATE ON "computer_group_members"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "dynamic_computer_groups_changed" AFTER INSERT OR DELETE ON "dynamic_computer_groups"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "dynamic_computer_groups_updated" AFTER UPDATE ON "dynamic_computer_groups"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "dynamic_group_members_changed" AFTER INSERT OR DELETE ON "dynamic_group_members"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "dynamic_group_members_updated" AFTER UPDATE ON "dynamic_group_members"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('groups');
--> statement-breakpoint
CREATE TRIGGER "apps_changed" AFTER INSERT OR DELETE ON "apps"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "apps_updated" AFTER UPDATE ON "apps"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "releases_changed" AFTER INSERT OR DELETE ON "releases"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "releases_updated" AFTER UPDATE ON "releases"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "win32_releases_changed" AFTER INSERT OR DELETE ON "win32_releases"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "win32_releases_updated" AFTER UPDATE ON "win32_releases"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "winget_releases_changed" AFTER INSERT OR DELETE ON "winget_releases"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "winget_releases_updated" AFTER UPDATE ON "winget_releases"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "detection_rules_changed" AFTER INSERT OR DELETE ON "detection_rules"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "detection_rules_updated" AFTER UPDATE ON "detection_rules"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "release_requirements_changed" AFTER INSERT OR DELETE ON "release_requirements"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "release_requirements_updated" AFTER UPDATE ON "release_requirements"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "release_scripts_changed" AFTER INSERT OR DELETE ON "release_scripts"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "release_scripts_updated" AFTER UPDATE ON "release_scripts"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "computer_group_releases_changed" AFTER INSERT OR DELETE ON "computer_group_releases"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "computer_group_releases_updated" AFTER UPDATE ON "computer_group_releases"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "dynamic_group_releases_changed" AFTER INSERT OR DELETE ON "dynamic_group_releases"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "dynamic_group_releases_updated" AFTER UPDATE ON "dynamic_group_releases"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "computer_apps_installs_changed" AFTER INSERT OR DELETE ON "computer_apps_installs"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
-- Devices repeat their last state regularly; only a different one is a change.
CREATE TRIGGER "computer_apps_installs_updated" AFTER UPDATE ON "computer_apps_installs"
FOR EACH ROW WHEN ((OLD.status, OLD.release_id, OLD.error, OLD.reinstall_requested_at)
	IS DISTINCT FROM (NEW.status, NEW.release_id, NEW.error, NEW.reinstall_requested_at))
EXECUTE FUNCTION "notify_dashboard_change"('apps');
--> statement-breakpoint
CREATE TRIGGER "wake_requests_changed" AFTER INSERT OR DELETE ON "wake_requests"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('tasks');
--> statement-breakpoint
CREATE TRIGGER "wake_requests_updated" AFTER UPDATE ON "wake_requests"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('tasks');
--> statement-breakpoint
CREATE TRIGGER "tasks_changed" AFTER INSERT OR DELETE ON "tasks"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('tasks');
--> statement-breakpoint
CREATE TRIGGER "tasks_updated" AFTER UPDATE ON "tasks"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('tasks');
--> statement-breakpoint
CREATE TRIGGER "client_updates_changed" AFTER INSERT OR DELETE ON "client_updates"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('client-updates');
--> statement-breakpoint
CREATE TRIGGER "client_updates_updated" AFTER UPDATE ON "client_updates"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('client-updates');
--> statement-breakpoint
CREATE TRIGGER "enrollment_tokens_changed" AFTER INSERT OR DELETE ON "enrollment_tokens"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('enrollment-tokens');
--> statement-breakpoint
CREATE TRIGGER "enrollment_tokens_updated" AFTER UPDATE ON "enrollment_tokens"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('enrollment-tokens');
--> statement-breakpoint
CREATE TRIGGER "user_changed" AFTER INSERT OR DELETE ON "user"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('users');
--> statement-breakpoint
CREATE TRIGGER "user_updated" AFTER UPDATE ON "user"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('users');
--> statement-breakpoint
CREATE TRIGGER "invitations_changed" AFTER INSERT OR DELETE ON "invitations"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('users');
--> statement-breakpoint
CREATE TRIGGER "invitations_updated" AFTER UPDATE ON "invitations"
FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION "notify_dashboard_change"('users');
--> statement-breakpoint
CREATE TRIGGER "passkey_changed" AFTER INSERT OR DELETE ON "passkey"
FOR EACH ROW EXECUTE FUNCTION "notify_dashboard_change"('users');
