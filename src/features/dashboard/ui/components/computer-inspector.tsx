"use client";

import { CircleAlert } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsAdministrator } from "@/features/auth/ui";
import { AssignedApps, ComputerGroups, useComputerAssignments } from "@/features/apps/ui";
import {
  ComputerInventory,
  ComputerOverview,
  InstalledSoftware,
  useComputerDetails,
  useComputerStatus,
  type ComputerDetail,
} from "@/features/computers/ui";
import { PowerActions } from "@/features/tasks/ui";
import { cn, relativeTime } from "@/lib/utils";

const tabs = ["overview", "inventory", "software", "apps", "groups"] as const;
const labels = {
  overview: "Overview",
  inventory: "Inventory",
  software: "Software",
  apps: "Apps",
  groups: "Groups",
} satisfies Record<(typeof tabs)[number], string>;
// Only the content below the header and tabs scrolls. The negative margin moves the scrollbar out of
// the text; on very short screens the minimum height makes the whole inspector scroll instead.
const scrollArea = "-mx-4 mt-0 min-h-48 flex-1 overflow-y-auto px-4 py-5 focus-visible:ring-inset";

const tabParam = parseAsStringLiteral(tabs).withDefault("overview");

export function useInspectorTab() {
  const [value, setTab] = useQueryState("tab", tabParam);
  return {
    value,
    onValueChange(next: string) {
      void setTab(tabParam.parse(next));
    },
  };
}

type Tab = ReturnType<typeof useInspectorTab>;

/** Fills its parent, which must be a flex column with a limited height. */
export function ComputerInspector({
  computer,
  tab,
}: {
  computer: ComputerDetail | null | undefined;
  tab: Tab;
}) {
  if (computer === undefined) {
    return (
      <div className="flex w-full flex-col gap-6 py-6">
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (!computer) {
    return <div className="py-6 text-sm text-muted-foreground">Computer not found.</div>;
  }
  return <Inspector computer={computer} tab={tab} />;
}

function Inspector({ computer, tab }: { computer: ComputerDetail; tab: Tab }) {
  const { isOnline, lastConnection } = useComputerStatus(computer);
  const admin = useIsAdministrator();
  return (
    <div className="@container flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
        <div className="flex shrink-0 flex-wrap items-center gap-4 py-5">
          <div aria-hidden className="relative hidden w-[72px] shrink-0 @sm:block">
            <div className="aspect-[1.55] rounded-[5px] border-[3px] border-[#28282f] bg-[url(/ribbons.svg)] bg-cover shadow-sm" />
            <div className="mx-auto h-2 w-3 bg-gradient-to-b from-zinc-500 to-zinc-300" />
            <div className="mx-auto h-0.5 w-8 rounded-full bg-zinc-400" />
          </div>
          <div className="min-w-0 flex-1 basis-44">
            <h1 className="break-all text-xl font-semibold tracking-tight">
              {computer.name || "Unnamed computer"}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              <span className={cn("size-2 rounded-full", isOnline ? "bg-emerald-500" : "bg-zinc-400")} />
              <span className="font-medium text-foreground">{isOnline ? "Online" : "Offline"}</span>
              <span>·</span>
              <span title={lastConnection ? new Date(lastConnection).toLocaleString() : undefined}>
                {lastConnection ? "Last seen " + relativeTime(lastConnection) : "Never seen"}
              </span>
            </div>
          </div>
          {admin && (
            <PowerActions key={computer.id} computerId={computer.id} name={computer.name} isOnline={isOnline} />
          )}
        </div>
        {admin ? (
          <AssignmentTabs computer={computer} tab={tab} lastConnection={lastConnection} />
        ) : (
          <div className={cn(scrollArea, "pt-0")}>
            <ComputerOverview computer={computer} lastConnection={lastConnection} />
          </div>
        )}
      </div>
    </div>
  );
}

function AssignmentTabs({ computer, tab, lastConnection }: {
  computer: ComputerDetail;
  tab: Tab;
  lastConnection?: number;
}) {
  const { data, isError, refetch } = useComputerAssignments(computer.id);
  const { data: details } = useComputerDetails(computer.id);
  const failed = data?.apps.filter((app) => app.status === "ERROR").length ?? 0;
  const counts = {
    overview: undefined,
    inventory: undefined,
    software: details?.applications?.length,
    apps: data?.apps.length,
    groups: data && data.staticGroups.length + data.dynamicGroups.length,
  };

  return (
    <Tabs {...tab} className="flex min-h-0 flex-1 flex-col">
      <TabsList
        aria-label="Computer details"
        className="flex h-auto w-full shrink-0 justify-start gap-4 overflow-x-auto rounded-none border-b bg-transparent p-0 @sm:gap-6"
      >
        {tabs.map((name) => (
          <TabsTrigger
            key={name}
            value={name}
            className="cursor-pointer gap-1.5 rounded-none border-b-2 border-transparent px-0 pb-2.5 text-[13px] hover:text-foreground focus-visible:ring-inset data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
          >
            {labels[name]}
            {counts[name] !== undefined && (
              <span className="text-xs font-normal tabular-nums text-muted-foreground">{counts[name]}</span>
            )}
            {name === "apps" && failed > 0 && (
              <span title={`${failed} failed`} className="text-destructive">
                <CircleAlert size={14} />
                <span className="sr-only">{failed} failed</span>
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="overview" className={scrollArea}>
        <ComputerOverview computer={computer} lastConnection={lastConnection} />
      </TabsContent>
      <TabsContent value="inventory" className={scrollArea}>
        <ComputerInventory computerId={computer.id} />
      </TabsContent>
      <TabsContent value="software" className={scrollArea}>
        <InstalledSoftware computerId={computer.id} />
      </TabsContent>
      {(["apps", "groups"] as const).map((name) => (
        <TabsContent key={name} value={name} className={cn(scrollArea, "space-y-4")}>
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
          {!data && !isError && <Skeleton aria-label={`Loading ${name}`} className="h-28" />}
          {data && (name === "apps" ? <AssignedApps apps={data.apps} /> : <ComputerGroups data={data} />)}
        </TabsContent>
      ))}
    </Tabs>
  );
}
