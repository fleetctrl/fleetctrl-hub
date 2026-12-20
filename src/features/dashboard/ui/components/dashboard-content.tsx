"use client";

import { useMemo } from "react";

import Link from "next/link";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  KeyRound,
  Monitor,
  Plus,
  Users,
  type LucideIcon,
} from "lucide-react";

import { useApps } from "@/features/apps/ui";
import { useClientUpdates } from "@/features/client-updates/ui";
import {
  useComputers,
  useComputerStatus,
  useOnlineCount,
  usePushedConnections,
  type ComputerListItem,
} from "@/features/computers/ui";
import { useEnrollmentTokens } from "@/features/device-auth/ui";
import { useDynamicGroups, useStaticGroups } from "@/features/groups/ui";
import { PageHeading } from "@/components/page-heading";
import { VirtualTable } from "@/components/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { Skeleton } from "@/components/ui/skeleton";
import { relativeTime } from "@/lib/utils";

type MetricProps = {
  title: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  href: string;
  color: string;
};

type ComputerRow = ComputerListItem;

const recentComputerColumns: ColumnDef<ComputerRow>[] = [
  {
    accessorKey: "name",
    header: "Computer",
    size: 192,
    cell: ({ row }) => (
      <Link
        href={`/computers/${row.original.id}`}
        className="flex min-w-0 items-center gap-3 hover:text-primary"
      >
        <Monitor className="size-[18px] shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-medium">
            {row.original.name ?? row.original.rustdeskId ?? "Unnamed"}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {row.original.loginUser ?? row.original.os ?? "No user"}
          </span>
        </div>
      </Link>
    ),
  },
  {
    accessorKey: "clientVersion",
    header: "Client",
    size: 80,
    cell: ({ row }) => row.original.clientVersion ?? "Unknown",
  },
  {
    id: "status",
    header: "Status",
    size: 95,
    cell: function StatusCell({ row }) {
      const { isOnline: online } = useComputerStatus(
        row.original.id,
        row.original.lastConnection,
      );

      return (
        <Badge variant={online ? "success" : "outline"}>
          <span className="size-1.5 rounded-full bg-current" />
          {online ? "Online" : "Offline"}
        </Badge>
      );
    },
  },
  {
    accessorKey: "lastConnection",
    header: () => <div className="text-right">Last seen</div>,
    size: 110,
    cell: function LastSeenCell({ row }) {
      const { lastConnection } = useComputerStatus(
        row.original.id,
        row.original.lastConnection,
      );
      return (
        <div className="text-right text-muted-foreground">
          {lastConnection ? relativeTime(lastConnection) : "Never"}
        </div>
      );
    },
  },
];

function RecentComputersTable({ computers }: { computers: ComputerRow[] }) {
  const table = useReactTable({
    data: computers,
    columns: recentComputerColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (computer) => computer.id,
  });

  return (
    <VirtualTable
      table={table}
      ariaLabel="Recent computers"
      emptyMessage="No computers enrolled."
      isInitialLoading={false}
      isLoadingMore={false}
      hasMore={false}
      onLoadMore={() => {}}
      height="19.375rem"
      estimateRowHeight={62}
      className="rounded-none border-0 shadow-none [&_td]:h-[62px] [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5 [&_th]:text-xs"
    />
  );
}

function Metric({
  title,
  value,
  detail,
  icon: Icon,
  href,
  color,
}: MetricProps) {
  return (
    <Link
      href={href}
      className="group min-w-0 rounded-2xl border bg-card p-4 shadow-xs transition-shadow hover:shadow-md sm:p-5"
    >
      <div className="flex items-center justify-between">
        <span className={`grid size-9 place-items-center rounded-lg ${color}`}>
          <Icon className="size-[19px]" />
        </span>
        <ArrowUpRight className="size-4 text-muted-foreground group-hover:text-primary" />
      </div>
      <h2 className="mt-4 text-sm font-medium">{title}</h2>
      <p className="mt-1 text-3xl font-semibold tracking-tight">
        {value.toLocaleString()}
      </p>
      <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{detail}</p>
    </Link>
  );
}

function FleetHealth({
  online,
  total,
  version,
  outdated,
}: {
  online: number;
  total: number;
  version?: string;
  outdated: number;
}) {
  const percentage = total ? Math.round((100 * online) / total) : 0;
  return (
    <section className="relative flex flex-col overflow-hidden rounded-2xl border border-[#303238] bg-[#191b21] p-6 text-white shadow-xs">
      <div className="pointer-events-none absolute inset-0 bg-[url(/isometric-grid.svg)] opacity-60 [mask-image:linear-gradient(black,transparent_80%)]" />
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <Activity className="size-5 text-chart-1" /> Fleet health
      </h2>
      <div className="relative mx-auto my-5 grid size-44 place-items-center">
        <svg
          viewBox="0 0 180 180"
          className="absolute inset-0 -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="90"
            cy="90"
            r="79"
            fill="none"
            stroke="#363841"
            strokeWidth="14"
          />
          <circle
            cx="90"
            cy="90"
            r="79"
            fill="none"
            stroke="var(--chart-1)"
            strokeWidth="14"
            pathLength="100"
            strokeDasharray={`${percentage} 100`}
          />
          <circle
            cx="90"
            cy="90"
            r="79"
            fill="none"
            stroke="#191b21"
            strokeWidth="16"
            pathLength="200"
            strokeDasharray="1 3"
          />
        </svg>
        <div className="text-center">
          <p className="text-4xl font-semibold tracking-tight">
            {total ? `${percentage}%` : "—"}
          </p>
          <p className="mt-1 text-sm text-zinc-300">Online</p>
        </div>
      </div>
      <div className="mb-5 flex justify-center gap-6 text-sm text-zinc-300">
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-chart-1" />
          Online <strong className="text-white">{online}</strong>
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-zinc-500" />
          Offline <strong className="text-white">{total - online}</strong>
        </span>
      </div>
      <Link
        href="/client"
        className="mt-auto grid gap-3 border-t border-white/15 pt-5 text-sm text-zinc-300 hover:text-white"
      >
        <span className="flex justify-between gap-2">
          Active client
          <span className="truncate font-medium text-white">
            {version ?? "Not selected"}
          </span>
        </span>
        <span className="flex justify-between gap-2">
          Updates needed
          <span className="font-medium text-white">
            {version ? outdated : "—"}
          </span>
        </span>
      </Link>
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div className="@container grid w-full gap-6" aria-busy="true">
      <Skeleton className="h-16 w-60 bg-secondary" />
      <div className="grid grid-cols-2 gap-4 @3xl:grid-cols-4">
        {[1, 2, 3, 4].map((key) => (
          <Skeleton key={key} className="h-48 rounded-2xl bg-secondary" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-2xl bg-secondary" />
    </div>
  );
}

export function DashboardContent() {
  const computers = useComputers();
  const apps = useApps();
  const staticGroups = useStaticGroups();
  const dynamicGroups = useDynamicGroups();
  const clientUpdates = useClientUpdates();
  const enrollmentTokens = useEnrollmentTokens();
  const pushed = usePushedConnections();
  const onlineComputers = useOnlineCount(computers ?? []);

  const recentComputers = useMemo(() => {
    const lastSeen = (computer: ComputerRow) =>
      Math.max(computer.lastConnection ?? 0, pushed.get(computer.id) ?? 0);
    return [...(computers ?? [])].sort((a, b) => lastSeen(b) - lastSeen(a));
  }, [computers, pushed]);

  const isLoading = [
    computers,
    apps,
    staticGroups,
    dynamicGroups,
    clientUpdates,
    enrollmentTokens,
  ].some((value) => value === undefined);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  const computerRows = computers ?? [];
  const appRows = apps ?? [];
  const staticGroupRows = staticGroups ?? [];
  const dynamicGroupRows = dynamicGroups ?? [];
  const clientUpdateRows = clientUpdates ?? [];
  const enrollmentTokenRows = enrollmentTokens ?? [];

  const totalComputers = computerRows.length;
  const totalGroups = staticGroupRows.length + dynamicGroupRows.length;
  const totalInstalls = appRows.reduce(
    (total, app) => total + (app.installedCount ?? 0),
    0,
  );
  const activeClientUpdate = clientUpdateRows.find(
    (update) => update.is_active,
  );
  const outdatedComputers = activeClientUpdate
    ? computerRows.filter(
        (computer) => computer.clientVersion !== activeClientUpdate.version,
      ).length
    : 0;
  const activeEnrollmentTokens = enrollmentTokenRows.filter((token) => {
    const hasUses = token.remainingUses === -1 || token.remainingUses > 0;
    const isExpired = token.expiresAt ? token.expiresAt < Date.now() : false;
    return !token.disabled && hasUses && !isExpired;
  }).length;
  return (
    <div className="@container flex w-full flex-col gap-6 pb-10">
      <PageHeading
        title="Fleet overview"
        description="Monitor your computers, apps, and client updates."
      >
        <Button asChild>
          <Link href="/apps/create">
            <Plus />
            Create app
          </Link>
        </Button>
      </PageHeading>

      <div className="grid grid-cols-2 gap-3 sm:gap-5 @3xl:grid-cols-4">
        <Metric
          title="Computers"
          value={totalComputers}
          detail={`${onlineComputers} online now`}
          icon={Monitor}
          href="/computers"
          color="bg-accent text-accent-foreground"
        />
        <Metric
          title="App installs"
          value={totalInstalls}
          detail={`${appRows.length} ${appRows.length === 1 ? "app" : "apps"} managed`}
          icon={Boxes}
          href="/apps"
          color="bg-chart-2/12 text-blue-700 dark:text-blue-300"
        />
        <Metric
          title="Groups"
          value={totalGroups}
          detail={`${staticGroupRows.length} static, ${dynamicGroupRows.length} dynamic`}
          icon={Users}
          href="/groups"
          color="bg-chart-5/15 text-violet-700 dark:text-violet-300"
        />
        <Metric
          title="Active keys"
          value={activeEnrollmentTokens}
          detail={`${enrollmentTokenRows.length} enrollment ${enrollmentTokenRows.length === 1 ? "key" : "keys"}`}
          icon={KeyRound}
          href="/keys"
          color="bg-success/10 text-success"
        />
      </div>
      <div className="grid gap-5 @min-[840px]:grid-cols-[minmax(310px,1fr)_2fr]">
        <FleetHealth
          online={onlineComputers}
          total={totalComputers}
          version={activeClientUpdate?.version}
          outdated={outdatedComputers}
        />
        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-xs">
          <div className="flex items-center justify-between gap-2 px-5 py-5">
            <h2 className="text-lg font-semibold tracking-tight">
              Recent computers
            </h2>
            <Link
              href="/computers"
              className="flex items-center gap-1 whitespace-nowrap text-sm font-medium text-primary hover:underline"
            >
              View all <ArrowRight className="size-4" />
            </Link>
          </div>
          {totalComputers ? (
            <RecentComputersTable computers={recentComputers} />
          ) : (
            <div className="flex h-80 flex-col items-center justify-center gap-3 px-5 text-center">
              <Monitor className="size-9 text-muted-foreground" />
              <h3 className="font-semibold">No computers enrolled</h3>
              <p className="text-sm text-muted-foreground">
                Use an enrollment key to connect your first computer.
              </p>
              <Button asChild variant="outline">
                <Link href="/keys">
                  <KeyRound />
                  Enrollment keys
                </Link>
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
