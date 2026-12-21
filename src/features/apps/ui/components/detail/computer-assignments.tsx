"use client";

import Link from "next/link";
import { CheckCircle2, CircleAlert, CircleDashed, CircleMinus, Clock3, LoaderCircle } from "lucide-react";
import { relativeTime } from "@/lib/utils";
import type { InstallStatus } from "../../../contract";
import type { useComputerAssignments } from "../../api";

type Assignments = NonNullable<ReturnType<typeof useComputerAssignments>["data"]>;
type App = Assignments["apps"][number];

const states = {
  INSTALLED: { label: "Installed", Icon: CheckCircle2, color: "text-emerald-600 dark:text-emerald-400" },
  INSTALLING: { label: "Installing", Icon: LoaderCircle, color: "text-primary" },
  PENDING: { label: "Pending", Icon: Clock3, color: "text-warning" },
  ERROR: { label: "Failed", Icon: CircleAlert, color: "text-destructive" },
  UNINSTALLED: { label: "Uninstalled", Icon: CircleMinus, color: "text-muted-foreground" },
  UNKNOWN: { label: "No report", Icon: CircleDashed, color: "text-muted-foreground" },
} satisfies Record<InstallStatus | "UNKNOWN", { label: string; Icon: typeof CheckCircle2; color: string }>;

export function ComputerGroups({ data }: { data: Assignments }) {
  if (!data.staticGroups.length && !data.dynamicGroups.length) {
    return <p className="text-sm text-muted-foreground">No group memberships.</p>;
  }
  return (
    <div className="space-y-6">
      <Memberships label="Static groups" groups={data.staticGroups} />
      <Memberships label="Dynamic groups" groups={data.dynamicGroups} />
    </div>
  );
}

function Memberships({ label, groups }: { label: string; groups: Assignments["staticGroups"] }) {
  if (!groups.length) return null;
  return (
    <section>
      <h2 className="mb-1.5 text-sm font-semibold">
        {label} <span className="ml-1 font-normal text-muted-foreground">{groups.length}</span>
      </h2>
      <ul className="divide-y divide-border/70 text-[13px]">
        {groups.map((group) => (
          <li key={group.id} className="py-2 [overflow-wrap:anywhere]">
            {group.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AssignedApps({ apps }: { apps: App[] }) {
  if (!apps.length) {
    return <p className="text-sm text-muted-foreground">No apps assigned to this computer.</p>;
  }
  return (
    <section aria-label="Assigned apps">
      <div className="flex justify-between gap-3 border-b pb-2 text-xs text-muted-foreground">
        <span>Assigned app</span>
        <span>Install status</span>
      </div>
      <ul className="divide-y divide-border/70">
        {apps.map((app) => (
          <AppRow key={app.id} app={app} />
        ))}
      </ul>
    </section>
  );
}

function AppRow({ app }: { app: App }) {
  const { Icon, label, color } = states[app.status ?? "UNKNOWN"];
  const differentVersion = app.reportedVersion && app.reportedVersion !== app.version;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 py-3 text-[13px]">
      <div className="flex min-w-0 flex-col items-start gap-0.5 [overflow-wrap:anywhere]">
        <Link
          prefetch={false}
          href={`/apps/${encodeURIComponent(app.id)}`}
          className="font-medium hover:text-primary hover:underline"
        >
          {app.name}
        </Link>
        <span className="text-xs text-muted-foreground">
          {app.action === "uninstall" ? "Uninstall " : differentVersion ? "Target " : ""}
          {app.version}
        </span>
      </div>
      <div className="flex flex-col items-end gap-0.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Icon size={14} className={color} />
          {label}
        </span>
        {app.statusUpdatedAt != null && (
          <time
            className="text-muted-foreground"
            dateTime={new Date(app.statusUpdatedAt).toISOString()}
            title={new Date(app.statusUpdatedAt).toLocaleString()}
          >
            {relativeTime(app.statusUpdatedAt)}
          </time>
        )}
      </div>
      {differentVersion && (
        <p className="col-span-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          Last report for version {app.reportedVersion}
        </p>
      )}
      {app.reinstallPending && <p className="col-span-2 text-xs text-muted-foreground">Reinstall pending</p>}
      {app.status === "ERROR" && app.error && (
        <details className="col-span-2 text-xs">
          <summary className="cursor-pointer text-destructive">Error details</summary>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{app.error}</p>
        </details>
      )}
    </li>
  );
}
