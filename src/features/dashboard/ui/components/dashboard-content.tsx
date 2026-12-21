"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { parseAsBoolean, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowLeft,
  ArrowUpRight,
  Columns2,
  Table2,
  ArrowUpDown,
  CircleArrowUp,
  ExternalLink,
  KeyRound,
  Monitor,
  Plus,
  Search,
  X,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { PinButton } from "./pinned-computers";
import { useApps } from "@/features/apps/ui";
import { useActiveClientUpdate } from "@/features/client-updates/ui";
import {
  ComputerDetailTabs,
  isOnline,
  matchesComputer,
  useComputers,
  useComputerDetailTab,
  usePushedConnections,
  ComputersTable,
  type FleetRow,
  type FleetSort,
} from "@/features/computers/ui";
import { KeyCreateDialog, useEnrollmentTokens } from "@/features/device-auth/ui";
import { useDynamicGroups, useStaticGroups } from "@/features/groups/ui";
import { useComputerTasks } from "@/features/tasks/ui";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentTime } from "@/hooks/use-current-time";
import { cn, relativeTime } from "@/lib/utils";

const views = ["All", "Online", "Offline", "Updates"] as const;
const params = {
  device: parseAsString,
  view: parseAsStringLiteral(views).withDefault("All"),
  sort: parseAsStringLiteral(["Name", "OS", "Last seen"] as const).withDefault("Name"),
  desc: parseAsBoolean,
  search: parseAsString.withDefault(""),
  layout: parseAsStringLiteral(["split", "table"] as const),
};
type Layout = "split" | "table";
const preference = "fleetctrl.layout";

export function DashboardContent() {
  const [{ layout, device }, setParams] = useQueryStates(params);
  const [preferred, setPreferred] = useState<Layout>("split");
  useEffect(() => {
    try {
      if (localStorage.getItem(preference) === "table") setPreferred("table");
    } catch {
      /* Storage is optional. */
    }
  }, []);
  // Direct links from pinned computers and Quick switch always open the inspector.
  const current = layout ?? (device ? "split" : preferred);
  function changeLayout(next: Layout, id = device) {
    setPreferred(next);
    void setParams({ layout: next, device: id });
    try {
      localStorage.setItem(preference, next);
    } catch {
      /* Keep the preference for this page. */
    }
  }
  return (
    <div className="flex h-dvh min-w-0 flex-col">
      <SiteHeader>
        <span className="text-sm font-medium">Fleet</span>
        <div
          role="group"
          aria-label="Fleet layout"
          className="ml-1 flex gap-0.5 rounded-lg bg-foreground/5 p-0.5 sm:ml-4"
        >
          {(["split", "table"] as const).map((mode) => {
            const Icon = mode === "split" ? Columns2 : Table2;
            const label = mode === "split" ? "Split" : "Table";
            return (
              <button
                key={mode}
                type="button"
                aria-label={label + " view"}
                title={label + " view"}
                aria-pressed={current === mode}
                onClick={() => changeLayout(mode)}
                className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
              >
                <Icon size={15} />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>
      </SiteHeader>
      <Fleet table={current === "table"} changeLayout={changeLayout} />
    </div>
  );
}

function Fleet({
  table,
  changeLayout,
}: {
  table: boolean;
  changeLayout: (layout: Layout, id?: string) => void;
}) {
  const computers = useComputers();
  const version = useActiveClientUpdate()?.version;
  const pushed = usePushedConnections();
  const now = useCurrentTime();
  const [{ device, view, sort, desc, search: query }, setParams] = useQueryStates(params);
  const layout = table ? "table" : "split";
  const descending = desc ?? sort === "Last seen";
  function sortBy(field: FleetSort) {
    void setParams({ sort: field, desc: field === sort ? !descending : null });
  }
  const input = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return (computers ?? [])
      .map((computer) => {
        const seen = Math.max(computer.lastConnection ?? 0, pushed.get(computer.id) ?? 0);
        return {
          computer,
          seen,
          online: isOnline(seen, now),
          update: !!version && computer.clientVersion !== version,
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
  const outsideFilter = selected && !filtered.some((row) => row.computer.id === selected);
  const reset = () => {
    setPreview(undefined);
    void setParams({ view: null, device: null, search: null, layout });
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
  if (!computers.length) return <FirstComputer />;

  const select = (id: string) => {
    setPreview(id);
    void setParams({ device: id, layout }, { history: device || table ? "replace" : "push" });
  };

  function filter(search: string) {
    setPreview(undefined);
    void setParams({ search, device: null, layout });
  }
  return (
    <div className="@container mx-2 flex min-h-0 flex-1 flex-col md:ml-0">
      <div
        className={cn(
          "grid min-h-0 flex-1 gap-2",
          !table && "@min-[740px]:grid-cols-[minmax(325px,34%)_minmax(0,1fr)]",
        )}
      >
        <section
          className={cn(
            "workspace-pane flex min-h-0 flex-col",
            !table && device && "hidden @min-[740px]:flex",
          )}
          aria-label="Fleet browser"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-3">
            <h1 className="text-[15px] font-semibold">
              Computers
              {table && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">{filtered.length}</span>
              )}
            </h1>
            {table && selected && !outsideFilter && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto h-7 text-xs"
                onClick={() => changeLayout("split", selected)}
              >
                <Columns2 />
                Inspect
              </Button>
            )}
            <KeyCreateDialog>
              <Button size="sm" variant="outline" className="h-7 text-xs">
                <Plus />
                Enroll
              </Button>
            </KeyCreateDialog>
          </div>
          <div
            className={cn(
              "mx-3 my-3 flex flex-col gap-3",
              table && "@min-[740px]:flex-row @min-[740px]:justify-between",
            )}
          >
            <div className={cn("relative", table && "@min-[740px]:w-[340px]")}>
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <input
                ref={input}
                aria-label="Filter computers"
                placeholder="Name, user, IP or RustDesk ID"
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
                    if (table) {
                      changeLayout("split", filtered[0].computer.id);
                    } else {
                      select(filtered[0].computer.id);
                      document.getElementById("fleet-results")?.focus();
                    }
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
              className={cn(
                "flex overflow-x-auto rounded-lg bg-secondary p-[3px]",
                table && "@min-[740px]:min-w-96",
              )}
              aria-label="Connection and client filters"
              role="group"
            >
              {views.map((label) => (
                <button
                  key={label}
                  aria-pressed={view === label}
                  title={
                    label === "Updates"
                      ? version
                        ? "Client version differs from " + version
                        : "No active client version"
                      : label
                  }
                  onClick={() => {
                    setPreview(undefined);
                    void setParams({ view: label, device: null, layout });
                  }}
                  className="flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 px-1 rounded-[6px] text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                >
                  {label}
                  <span className="text-[11px] font-normal tabular-nums">{counts[label]}</span>
                </button>
              ))}
            </div>
          </div>
          {!table && (
            <div className="flex items-center justify-between border-y bg-muted/60 px-4 py-1.5 text-xs text-muted-foreground">
              <span>
                {filtered.length} {filtered.length === 1 ? "computer" : "computers"}
              </span>
              <button
                type="button"
                className="flex cursor-pointer items-center gap-1.5 hover:text-foreground"
                aria-label={`Sorted by ${sort}. Switch sort order`}
                onClick={() => sortBy(sort === "Name" ? "Last seen" : "Name")}
              >
                {sort}
                <ArrowUpDown size={12} />
              </button>
            </div>
          )}
          {filtered.length && table ? (
            <ComputersTable
              rows={filtered}
              selected={selected}
              select={select}
              sort={sort}
              descending={descending}
              onSort={sortBy}
              onDeleted={(id) => {
                if (id === selected) {
                  setPreview(undefined);
                  void setParams({ device: null });
                }
              }}
            />
          ) : filtered.length ? (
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
          <Link
            href="/client"
            className="flex items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground hover:text-foreground"
          >
            <CircleArrowUp size={14} />
            Active client{" "}
            <span className="ml-auto font-mono text-foreground">{version ?? "Not selected"}</span>
            <ArrowUpRight size={13} />
          </Link>
        </section>

        {!table && (
          <section
            className={cn("workspace-pane min-h-0 flex-col", device ? "flex" : "hidden @min-[740px]:flex")}
            aria-label="Computer inspector"
          >
            <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4 text-[13px] font-medium">
              <button
                className="flex items-center gap-1 @min-[740px]:hidden"
                onClick={() => void setParams({ device: null, layout: "split" })}
              >
                <ArrowLeft size={16} />
                Computers
              </button>
              <span className="hidden items-center gap-2 @min-[740px]:flex">
                <Monitor size={15} />
                Computer details
              </span>
              <div className="ml-auto flex items-center gap-3">
                {selected && <PinButton id={selected} />}
                {selected && (
                  <Link
                    className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground hover:text-foreground"
                    href={`/computers/${encodeURIComponent(selected)}`}
                  >
                    Open page <ExternalLink size={13} />
                  </Link>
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
              <div key={selected} className="min-h-0 flex-1 overflow-y-auto px-5 lg:px-7">
                <Device id={selected} />
              </div>
            ) : (
              <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
                Select a computer to inspect it.
              </div>
            )}
          </section>
        )}
      </div>
      <FleetSummary now={now} />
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
                <span title="Client version differs from the active release">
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

function Device({ id }: { id: string }) {
  // Scanning a list should not fetch task histories for every previewed computer.
  const [activity, setActivity] = useState(false);
  const detail = useComputerDetailTab(id, useComputerTasks(id, activity));
  return <ComputerDetailTabs detail={detail} onActivity={() => setActivity(true)} />;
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

function FirstComputer() {
  return (
    <section className="workspace-pane mx-2 mb-2 grid flex-1 place-items-center overflow-auto p-6 md:ml-0">
      <div className="max-w-[440px] py-10">
        <div className="mb-9 w-36 rounded-lg border-[5px] border-zinc-800 bg-[url(/ribbons.svg)] bg-cover shadow-sm aspect-[1.6] relative before:absolute before:top-full before:left-1/2 before:h-5 before:w-6 before:-translate-x-1/2 before:bg-gradient-to-b before:from-zinc-600 before:to-zinc-300 after:absolute after:top-[calc(100%+20px)] after:left-1/2 after:h-1 after:w-16 after:-translate-x-1/2 after:rounded-full after:bg-zinc-400" />
        <h1 className="text-2xl font-semibold tracking-tight">Connect your first computer</h1>
        <ol className="my-6 grid list-decimal gap-3 pl-5 text-sm leading-6 text-muted-foreground">
          <li>Create an enrollment key and copy it.</li>
          <li>
            Install the{" "}
            <a
              href="https://github.com/fleetctrl/fleetctrl-client/releases"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline underline-offset-2"
            >
              FleetCtrl client
            </a>{" "}
            on Windows and use the key to enroll the computer.
          </li>
          <li>Check for the computer here after its first connection.</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <KeyCreateDialog>
            <Button>
              <KeyRound />
              Create enrollment key
            </Button>
          </KeyCreateDialog>
          <Button variant="outline" asChild>
            <Link href="/keys">Manage keys</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
