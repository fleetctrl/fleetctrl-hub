"use client";

import { versionSortKey } from "@/lib/version-sort-key";
import { useMemo, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { parseAsBoolean, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  CircleArrowUp,
  ExternalLink,
  Monitor,
  Plus,
  Search,
  X,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { PinButton } from "./pinned-computers";
import { ComputerInspector, useInspectorTab } from "./computer-inspector";
import { useIsAdministrator } from "@/features/auth/ui";
import { useApps, useComputerAssignments } from "@/features/apps/ui";
import { useActiveClientUpdate } from "@/features/client-updates/ui";
import {
  isOnline,
  mergePresence,
  matchesComputer,
  useComputers,
  useComputer,
  useComputerDetails,
  usePushedPresence,
  DeleteComputerDialog,
  type ComputerListItem,
} from "@/features/computers/ui";
import { EnrollmentDialog } from "./enrollment-dialog";
import { useEnrollmentTokens } from "@/features/device-auth/ui";
import { useTasksLoaded } from "@/features/tasks/ui";
import { useDynamicGroups, useStaticGroups } from "@/features/groups/ui";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentTime } from "@/hooks/use-current-time";
import { cn, relativeTime } from "@/lib/utils";

const views = ["All", "Online", "Offline", "Updates"] as const;
type FleetRow = {
  computer: ComputerListItem;
  seen: number;
  online: boolean;
  update: boolean;
};

const sortFields = ["Name", "OS", "Last seen"] as const;
const params = {
  device: parseAsString,
  view: parseAsStringLiteral(views).withDefault("All"),
  sort: parseAsStringLiteral(sortFields).withDefault("Name"),
  desc: parseAsBoolean,
  search: parseAsString.withDefault(""),
};

export function DashboardContent({ hubUrl }: { hubUrl?: string }) {
  return (
    <div className="flex h-dvh min-w-0 flex-col">
      <SiteHeader page="Fleet" />
      <Fleet hubUrl={hubUrl} />
    </div>
  );
}

function Fleet({ hubUrl }: { hubUrl?: string }) {
  const tab = useInspectorTab();
  const computers = useComputers();
  const admin = useIsAdministrator();
  const release = useActiveClientUpdate(admin);
  const version = admin ? release?.version : undefined;
  const pushed = usePushedPresence();
  const now = useCurrentTime();
  const [{ device, view: selectedView, sort, desc, search: query }, setParams] = useQueryStates(params);
  const view = !admin && selectedView === "Updates" ? "All" : selectedView;
  const descending = desc ?? sort === "Last seen";
  const input = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return (computers ?? [])
      .map((computer) => {
        const presence = mergePresence(computer, pushed.get(computer.id));
        return {
          computer,
          seen: presence.lastConnection ?? 0,
          online: isOnline(presence, now),
          update: !!version && !!computer.clientVersion && versionSortKey(computer.clientVersion) < versionSortKey(version),
        };
      })
      .sort((a, b) => {
        const name = collator.compare(a.computer.name, b.computer.name);
        const comparison =
          sort === "Last seen"
            ? a.seen - b.seen
            : sort === "OS"
              ? collator.compare(a.computer.os ?? "", b.computer.os ?? "")
              : name;
        return (descending ? -comparison : comparison) || name;
      });
  }, [computers, now, pushed, version, sort, descending]);

  const online = rows.filter((row) => row.online).length;
  const counts = {
    All: rows.length,
    Online: online,
    Offline: rows.length - online,
    Updates: rows.filter((row) => row.update).length,
  };
  const filtered = rows.filter((row) => {
    if (
      (view === "Online" && !row.online) ||
      (view === "Offline" && row.online) ||
      (view === "Updates" && !row.update)
    )
      return false;
    return matchesComputer(row.computer, query);
  });
  // Keep the preview on the same machine while heartbeats reorder the list.
  const [preview, setPreview] = useState<string>();
  const first = filtered[0]?.computer.id;
  const selected = device ?? (preview && rows.some((row) => row.computer.id === preview) ? preview : first);
  useEffect(() => {
    if (!preview && first) setPreview(first);
  }, [first, preview]);
  const selectedComputer = rows.find((row) => row.computer.id === selected)?.computer;
  const outsideFilter = selectedComputer && !filtered.some((row) => row.computer.id === selected);
  const reset = () => {
    setPreview(undefined);
    void setParams({ view: null, device: null, search: null });
  };

  useEffect(() => {
    function focusFilter(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.matches("input,textarea,select") || event.target.isContentEditable)
      )
        return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", focusFilter);
    return () => window.removeEventListener("keydown", focusFilter);
  }, []);

  if (!computers) return <Skeleton className="mx-2 mb-2 flex-1 bg-card" aria-label="Loading fleet" />;
  if (!computers.length) return admin ? <FirstComputer hubUrl={hubUrl} /> : (
    <div className="workspace-pane mx-2 mb-2 grid flex-1 place-content-center text-sm text-muted-foreground">
      No computers have been enrolled yet.
    </div>
  );

  const select = (id: string) => {
    setPreview(id);
    void setParams({ device: id }, { history: device ? "replace" : "push" });
  };

  function filter(search: string) {
    setPreview(undefined);
    void setParams({ search, device: null });
  }
  return (
    <div className="@container mx-2 flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 gap-2 @min-[740px]:grid-cols-[minmax(325px,34%)_minmax(0,1fr)]">
        <section
          className={cn("workspace-pane flex min-h-0 flex-col", device && "hidden @min-[740px]:flex")}
          aria-label="Fleet browser"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-3">
            <h1 className="text-[15px] font-semibold">Computers</h1>
            {admin && (
              <EnrollmentDialog hubUrl={hubUrl}>
                <Button size="sm" variant="outline" className="h-7 text-xs">
                  <Plus />
                  Enroll
                </Button>
              </EnrollmentDialog>
            )}
          </div>
          <div className="m-3 flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <input
                ref={input}
                aria-label="Filter computers"
                placeholder="Name, user, IP, OS or client version"
                className="h-9 w-full rounded-md border bg-muted pr-8 pl-8 text-[13px] outline-none focus:border-ring focus:bg-card focus:ring-2 focus:ring-ring/20"
                value={query}
                onChange={(event) => {
                  filter(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    filter("");
                  }
                  if ((event.key === "Enter" || event.key === "ArrowDown") && filtered.length) {
                    event.preventDefault();
                    select(filtered[0].computer.id);
                    document.getElementById("fleet-results")?.focus();
                  }
                }}
              />
              {query ? (
                <button
                  className="absolute inset-y-0 right-0 grid w-9 place-items-center text-muted-foreground"
                  aria-label="Clear filter"
                  onClick={() => {
                    filter("");
                    input.current?.focus();
                  }}
                >
                  <X size={14} />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute top-2 right-3 text-xs text-muted-foreground">
                  /
                </kbd>
              )}
            </div>
            <div
              className="flex overflow-x-auto rounded-lg bg-secondary p-[3px]"
              aria-label="Connection and client filters"
              role="group"
            >
              {views.filter((label) => admin || label !== "Updates").map((label) => (
                <button
                  key={label}
                  aria-pressed={view === label}
                  title={
                    label === "Updates"
                      ? version
                        ? "Client version older than " + version
                        : "No active client version"
                      : label
                  }
                  onClick={() => {
                    setPreview(undefined);
                    void setParams({ view: label, device: null });
                  }}
                  className="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 px-1 rounded-[6px] text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                >
                  {label}
                  <span className="text-[11px] font-normal tabular-nums">{counts[label]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between border-y bg-muted/60 px-4 py-1 text-xs text-muted-foreground">
            <span>
              {filtered.length} {filtered.length === 1 ? "computer" : "computers"}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex h-6 cursor-pointer items-center gap-1.5 hover:text-foreground"
                  aria-label={`Sort computers by ${sort}, ${descending ? "descending" : "ascending"}`}
                >
                  {descending ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                  {sort}
                  <ChevronDown size={12} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={sort}>
                  {sortFields.map((field) => (
                    <DropdownMenuRadioItem
                      key={field}
                      value={field}
                      onSelect={() => void setParams({ sort: field, desc: null })}
                    >
                      {field}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={descending ? "desc" : "asc"}
                  onValueChange={(direction) => void setParams({ desc: direction === "desc" })}
                >
                  <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {filtered.length ? (
            <ComputerList rows={filtered} selected={selected} select={select} />
          ) : (
            <div className="grid flex-1 place-content-center gap-3 p-6 text-center text-sm text-muted-foreground">
              {view === "Updates" && !version ? (
                <Link href="/client" className="text-primary">
                  Choose an active client version
                </Link>
              ) : (
                "No matching computers"
              )}
              <Button variant="outline" size="sm" onClick={reset}>
                Show all
              </Button>
            </div>
          )}
          {admin && (
            <Link
              href="/client"
              className="flex items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground hover:text-foreground"
            >
              <CircleArrowUp size={14} />
              Active client{" "}
              <span className="ml-auto font-mono text-foreground">{version ?? "Not selected"}</span>
              <ArrowUpRight size={13} />
            </Link>
          )}
        </section>

        <section
          className={cn("workspace-pane min-h-0 flex-col", device ? "flex" : "hidden @min-[740px]:flex")}
          aria-label="Computer inspector"
        >
          <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4 text-[13px] font-medium">
            <button
              className="flex items-center gap-1 @min-[740px]:hidden"
              onClick={() => void setParams({ device: null })}
            >
              <ArrowLeft size={16} />
              Computers
            </button>
            <span className="hidden items-center gap-2 @min-[740px]:flex">
              <Monitor size={15} />
              Computer details
            </span>
            <div className="ml-auto flex items-center gap-2">
              {selectedComputer && <PinButton id={selectedComputer.id} />}
              {selectedComputer && (
                <Link
                  className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground hover:text-foreground"
                  href={`/computers/${encodeURIComponent(selectedComputer.id)}${tab.value === "overview" ? "" : `?tab=${tab.value}`}`}
                >
                  Open page <ExternalLink size={13} />
                </Link>
              )}
              {admin && selectedComputer && (
                <DeleteComputerDialog
                  key={selectedComputer.id}
                  computerId={selectedComputer.id}
                  name={selectedComputer.name}
                  onDeleted={() => {
                    setPreview(undefined);
                    void setParams({ device: null });
                  }}
                />
              )}
            </div>
          </div>
          {outsideFilter && (
            <div className="flex items-center justify-between gap-2 border-b bg-muted px-4 py-2 text-xs">
              Outside the current filter
              <button
                className="cursor-pointer text-primary"
                onClick={() => {
                  void setParams({ view: null, search: null, device: selected });
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          {selected ? (
            <div className="flex min-h-0 flex-1 flex-col px-5 lg:px-7">
              <Device id={selected} tab={tab} />
            </div>
          ) : (
            <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
              Select a computer to inspect it.
            </div>
          )}
        </section>
      </div>
      {admin && <FleetSummary now={now} />}
    </div>
  );
}

function ComputerList({
  rows,
  selected,
  select,
}: {
  rows: FleetRow[];
  selected?: string;
  select: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: rows.length,
    useFlushSync: false,
    getScrollElement: () => ref.current,
    estimateSize: () => 62,
    getItemKey: (index) => rows[index].computer.id,
    overscan: 5,
  });
  const active = rows.findIndex((row) => row.computer.id === selected);
  useEffect(() => {
    if (active >= 0) list.scrollToIndex(active, { align: "auto" });
  }, [active, list]);
  return (
    <div
      id="fleet-results"
      role="listbox"
      aria-label="Computers"
      tabIndex={0}
      ref={ref}
      aria-activedescendant={active >= 0 ? `computer-${active}` : undefined}
      className="min-h-0 flex-1 overflow-auto p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const index = Math.max(0, Math.min(rows.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)));
        select(rows[index].computer.id);
      }}
    >
      <div className="relative" style={{ height: list.getTotalSize() }}>
        {list.getVirtualItems().map(({ index, start, key }) => {
          const { computer, seen, online, update } = rows[index];
          return (
            <div
              key={key}
              role="option"
              aria-selected={selected === computer.id}
              aria-setsize={rows.length}
              aria-posinset={index + 1}
              id={`computer-${index}`}
              onClick={() => {
                ref.current?.focus({ preventScroll: true });
                select(computer.id);
              }}
              style={{ transform: `translateY(${start}px)` }}
              className="absolute inset-x-0 top-0 flex h-[60px] cursor-pointer items-center gap-3 rounded-lg px-3 hover:bg-muted aria-selected:bg-accent aria-selected:text-accent-foreground"
            >
              <span className="relative shrink-0">
                <Monitor size={19} strokeWidth={1.6} />
                <span
                  className={cn(
                    "absolute -right-0.5 bottom-0 size-2 rounded-full ring-2 ring-card",
                    online ? "bg-emerald-500" : "bg-zinc-400",
                  )}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">
                  {computer.name || "Unnamed computer"}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {computer.loginUser || computer.ip || computer.os || "No user"}
                </span>
              </span>
              {update && (
                <span title="Client version older than the active release">
                  <CircleArrowUp size={14} className="text-warning" />
                  <span className="sr-only">Update needed</span>
                </span>
              )}
              <span className="text-right text-[11px] tabular-nums text-muted-foreground">
                <span className="sr-only">{online ? "Online" : "Offline"}</span>
                {seen ? relativeTime(seen) : "Never"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Device({ id, tab }: { id: string; tab: ReturnType<typeof useInspectorTab> }) {
  const admin = useIsAdministrator();
  // Keep the previous computer until the next one is loaded, so switching doesn't flash placeholders.
  const [shown, setShown] = useState(id);
  const computer = useComputer(shown);
  const stale = shown !== id;
  const Preload = admin ? PreloadForAdministrator : PreloadComputer;
  return (
    <>
      {stale && <Preload key={id} id={id} onLoaded={setShown} />}
      {/* Inert, because its actions would apply to the previous computer. */}
      <div
        inert={stale}
        aria-busy={stale}
        className={cn("flex min-h-0 flex-1 flex-col", stale && "opacity-60 transition-opacity delay-300")}
      >
        <ComputerInspector key={shown} computer={computer} tab={tab} />
      </div>
    </>
  );
}

type PreloadProps = { id: string; onLoaded: (id: string) => void };

function PreloadComputer({ id, onLoaded }: PreloadProps) {
  const loaded = useComputer(id) !== undefined;
  useEffect(() => {
    if (loaded) onLoaded(id);
  }, [loaded, id, onLoaded]);
  return null;
}

/** Also loads what only administrators see in the inspector. A failed request counts as loaded. */
function PreloadForAdministrator({ id, onLoaded }: PreloadProps) {
  const computer = useComputer(id);
  const details = useComputerDetails(id);
  const assignments = useComputerAssignments(id);
  const tasksLoaded = useTasksLoaded(id);
  const loaded = computer !== undefined && !details.isPending && !assignments.isPending && tasksLoaded;
  useEffect(() => {
    if (loaded) onLoaded(id);
  }, [loaded, id, onLoaded]);
  return null;
}

function FleetSummary({ now }: { now: number }) {
  const apps = useApps();
  const groups = useStaticGroups();
  const dynamic = useDynamicGroups();
  const keys = useEnrollmentTokens();
  const active = keys?.filter(
    (key) =>
      !key.disabled &&
      (key.remainingUses === -1 || key.remainingUses > 0) &&
      (!key.expiresAt || key.expiresAt > now),
  ).length;
  return (
    <footer className="flex min-h-9 flex-wrap items-center gap-x-4 px-2 text-xs tabular-nums text-muted-foreground">
      {apps && (
        <Link href="/apps" className="hover:text-foreground">
          {apps.length} apps · {apps.reduce((sum, app) => sum + app.installedCount, 0)} installs
        </Link>
      )}
      {groups && dynamic && (
        <Link href="/groups" className="hover:text-foreground">
          {groups.length} static · {dynamic.length} dynamic groups
        </Link>
      )}
      {keys && (
        <Link href="/keys" className="hidden hover:text-foreground sm:inline">
          {active} of {keys.length} keys active
        </Link>
      )}
      <Link href="/apps/create" className="ml-auto hidden items-center gap-1 hover:text-foreground sm:flex">
        <Plus size={13} />
        Create app
      </Link>
    </footer>
  );
}

function FirstComputer({ hubUrl }: { hubUrl?: string }) {
  return (
    <section className="workspace-pane mx-2 mb-2 grid flex-1 place-items-center overflow-auto p-6">
      <div className="max-w-[440px] py-10">
        <div className="mb-9 w-36 rounded-lg border-[5px] border-zinc-800 bg-[url(/ribbons.svg)] bg-cover shadow-sm aspect-[1.6] relative before:absolute before:top-full before:left-1/2 before:h-5 before:w-6 before:-translate-x-1/2 before:bg-gradient-to-b before:from-zinc-600 before:to-zinc-300 after:absolute after:top-[calc(100%+20px)] after:left-1/2 after:h-1 after:w-16 after:-translate-x-1/2 after:rounded-full after:bg-zinc-400" />
        <h1 className="text-2xl font-semibold tracking-tight">Connect your first computer</h1>
        <p className="my-5 text-sm leading-6 text-muted-foreground">
          Install FleetCtrl on a Windows computer, then connect it using the desktop app or a command with an enrollment key.
        </p>
        <div className="flex flex-wrap gap-2">
          <EnrollmentDialog hubUrl={hubUrl}>
            <Button>
              <Plus />
              Enroll
            </Button>
          </EnrollmentDialog>
          <Button variant="outline" asChild>
            <Link href="/keys">Manage keys</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
