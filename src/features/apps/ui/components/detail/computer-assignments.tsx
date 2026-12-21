"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Boxes,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  CircleMinus,
  Clock3,
  LoaderCircle,
  Users,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { InstallStatus } from "../../../contract";
import { useComputerAssignments } from "../../api";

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

export function ComputerAssignments({ computerId }: { computerId: string }) {
  const { data, isError, refetch } = useComputerAssignments(computerId);
  const [expanded, setExpanded] = useState(false);
  if (!data && !isError)
    return <Skeleton aria-label="Loading groups and apps" className="h-28 @min-[650px]:col-span-2" />;

  const count = data ? data.staticGroups.length + data.dynamicGroups.length : 0;
  const failed = data?.apps.filter((app) => app.status === "ERROR").length ?? 0;
  const limit = 5;
  return (
    <div className="min-w-0 space-y-6 @min-[650px]:col-span-2">
      {isError && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground"
        >
          {data ? "Groups and apps may be out of date." : "Couldn't load groups and apps."}
          <button type="button" className="cursor-pointer text-primary" onClick={() => void refetch()}>
            Retry
          </button>
        </div>
      )}
      {data && (
        <>
          <section aria-label="Groups">
            <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
              <Users className="size-4 text-muted-foreground" /> Groups
              <span className="font-normal text-muted-foreground">{count}</span>
            </h2>
            <dl className="text-[13px]">
              <Memberships label="Static" groups={data.staticGroups} />
              <Memberships label="Dynamic" groups={data.dynamicGroups} />
            </dl>
            {!count && <p className="text-[13px] text-muted-foreground">No group memberships.</p>}
          </section>
          <section aria-label="Assigned apps">
            <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
              <Boxes className="size-4 text-muted-foreground" /> Assigned apps
              <span className="font-normal text-muted-foreground">{data.apps.length}</span>
              {failed > 0 && (
                <span className="ml-auto text-xs font-medium text-destructive">{failed} failed</span>
              )}
            </h2>
            {!data.apps.length ? (
              <p className="text-[13px] text-muted-foreground">No apps assigned to this computer.</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {(expanded ? data.apps : data.apps.slice(0, limit)).map((app) => (
                  <AppRow key={app.id} app={app} />
                ))}
              </ul>
            )}
            {data.apps.length > limit && (
              <button
                type="button"
                aria-expanded={expanded}
                className="mt-1 cursor-pointer text-xs font-medium text-primary hover:underline"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Show fewer apps" : `Show all ${data.apps.length} apps`}
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Memberships({ label, groups }: { label: string; groups: Assignments["staticGroups"] }) {
  if (!groups.length) return null;
  return (
    <div className="grid grid-cols-[min(30%,9rem)_minmax(0,1fr)] items-baseline gap-3 border-b border-border/70 py-2 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{groups.map((group) => group.name).join(", ")}</dd>
    </div>
  );
}

function AppRow({ app }: { app: App }) {
  const { Icon, label, color } = states[app.status ?? "UNKNOWN"];
  const differentVersion = app.reportedVersion && app.reportedVersion !== app.version;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 py-2 text-[13px]">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 [overflow-wrap:anywhere]">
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
      <span
        className="inline-flex items-center gap-1.5 text-xs"
        title={app.statusUpdatedAt ? new Date(app.statusUpdatedAt).toLocaleString() : undefined}
      >
        <Icon size={14} className={color} />
        {label}
      </span>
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
