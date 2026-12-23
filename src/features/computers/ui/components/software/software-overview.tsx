"use client";

import { ArrowLeft, Search } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useSoftware, useSoftwareInstallations, type SoftwareItem } from "../../api";
import { formatDay } from "../detail/computer-inventory";

const params = {
  search: parseAsString.withDefault(""),
  app: parseAsString,
  /** An empty value selects installations without a version. */
  version: parseAsString,
};

// Skips rendering of rows outside the viewport, since a large fleet has thousands of them.
const row = "[content-visibility:auto] [contain-intrinsic-size:auto_3.5rem]";

export function SoftwareOverview() {
  const [{ search, app, version }, setParams] = useQueryStates(params);
  const { data: software, isError, refetch } = useSoftware();
  const term = search.trim().toLowerCase();
  const matches = software?.filter(({ name, publisher }) =>
    [name, publisher].some((value) => value?.toLowerCase().includes(term)),
  );

  // Keep the previous application with its version filter until the next one is loaded.
  const installations = useSoftwareInstallations(app);
  const stale = app !== null && installations.isPlaceholderData;
  const [loaded, setLoaded] = useState({ app, version });
  if (!stale && (loaded.app !== app || loaded.version !== version)) setLoaded({ app, version });
  const shown = stale ? loaded : { app, version };
  const selected = software?.find((item) => item.key === shown.app);

  return (
    <div className="@container mx-2 mb-2 flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 gap-2 @min-[740px]:grid-cols-[minmax(325px,34%)_minmax(0,1fr)]">
        <section
          className={cn("workspace-pane flex min-h-0 flex-col", app && "hidden @min-[740px]:flex")}
          aria-label="Installed software"
        >
          <div className="flex items-baseline justify-between gap-2 px-4 pt-3">
            <h1 className="text-[15px] font-semibold">Software</h1>
            {matches && <span className="text-xs tabular-nums text-muted-foreground">{matches.length}</span>}
          </div>
          <div className="relative m-3">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              type="search"
              className="pl-8"
              aria-label="Search software"
              placeholder="Search by name or publisher…"
              value={search}
              onChange={(event) => void setParams({ search: event.target.value })}
            />
          </div>
          {matches?.length ? (
            <ul className="min-h-0 flex-1 overflow-y-auto border-t p-1.5">
              {matches.map((item) => (
                <li key={item.key} className={row}>
                  <button
                    type="button"
                    aria-pressed={item.key === app}
                    onClick={() => void setParams({ app: item.key, version: null })}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{item.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {item.publisher ?? "Unknown publisher"}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs tabular-nums">
                      {plural(item.computers, "computer")}
                      <span className="block text-muted-foreground">
                        {item.versions.length === 1
                          ? (item.versions[0].version ?? "Unknown version")
                          : plural(item.versions.length, "version")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Message>
              {software ? (
                software.length ? (
                  "No software matches the search."
                ) : (
                  "No computer has reported its software yet. Computers need an up-to-date client."
                )
              ) : isError ? (
                <LoadError onRetry={() => void refetch()} />
              ) : (
                <Skeleton aria-label="Loading software" className="h-28 w-full" />
              )}
            </Message>
          )}
        </section>

        <section
          className={cn("workspace-pane min-h-0 flex-col", app ? "flex" : "hidden @min-[740px]:flex")}
          aria-label="Software details"
        >
          {app && (
            <button
              type="button"
              className="flex h-12 shrink-0 cursor-pointer items-center gap-1 border-b px-4 text-[13px] font-medium @min-[740px]:hidden"
              onClick={() => void setParams({ app: null, version: null })}
            >
              <ArrowLeft size={16} />
              Software
            </button>
          )}
          {selected ? (
            <SoftwareDetail
              key={selected.key}
              item={selected}
              version={shown.version}
              onVersionChange={(next) => void setParams({ version: next })}
              installations={installations}
              stale={stale}
            />
          ) : (
            <Message>
              {app && software ? "No computer has this software." : "Select software to see who has it."}
            </Message>
          )}
        </section>
      </div>
    </div>
  );
}

function SoftwareDetail({
  item,
  version,
  onVersionChange,
  installations: { data, isError, refetch },
  stale,
}: {
  item: SoftwareItem;
  version: string | null;
  onVersionChange: (version: string | null) => void;
  installations: ReturnType<typeof useSoftwareInstallations>;
  /** The next application is loading. */
  stale: boolean;
}) {
  const installations = data?.filter((entry) => version === null || (entry.version ?? "") === version);
  return (
    <div
      inert={stale}
      aria-busy={stale}
      className={cn("flex min-h-0 flex-1 flex-col", stale && "opacity-60 transition-opacity delay-300")}
    >
      <div className="shrink-0 border-b px-5 py-4 lg:px-7">
        <h2 className="text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">{item.name}</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {item.publisher ?? "Unknown publisher"} · {plural(item.computers, "computer")}
        </p>
        <div role="group" aria-label="Filter by version" className="mt-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto p-0.5">
          <VersionButton pressed={version === null} label="All versions" count={item.computers} onClick={() => onVersionChange(null)} />
          {item.versions.map((entry) => {
            const value = entry.version ?? "";
            return (
              <VersionButton
                key={value}
                pressed={version === value}
                label={entry.version ?? "Unknown version"}
                count={entry.computers}
                onClick={() => onVersionChange(value)}
              />
            );
          })}
        </div>
      </div>
      {installations ? (
        <ul aria-label="Computers" className="min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto px-5 lg:px-7">
          {installations.map((entry, index) => (
            <li key={index} className={cn(row, "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 text-[13px]")}>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <Link
                  prefetch={false}
                  href={`/dashboard?device=${encodeURIComponent(entry.computerId)}&tab=software`}
                  className="font-medium hover:text-primary hover:underline"
                >
                  {entry.computerName || "Unnamed computer"}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {[entry.loginUser, entry.architecture, entry.scope === "user" && "one user only"]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <div className="text-right text-xs">
                <span className="tabular-nums">{entry.version ?? "—"}</span>
                {entry.installedOn && (
                  <span className="block text-muted-foreground">Installed {formatDay(entry.installedOn)}</span>
                )}
              </div>
            </li>
          ))}
          {installations.length === 0 && (
            <li className="py-4 text-[13px] text-muted-foreground">No computer has this version.</li>
          )}
        </ul>
      ) : (
        <Message>
          {isError ? (
            <LoadError onRetry={() => void refetch()} />
          ) : (
            <Skeleton aria-label="Loading computers" className="h-28 w-full" />
          )}
        </Message>
      )}
    </div>
  );
}

function VersionButton({ pressed, label, count, onClick }: {
  pressed: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="cursor-pointer rounded-md border px-2 py-1 text-xs tabular-nums text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground"
    >
      {label} <span className="ml-1 font-semibold">{count}</span>
    </button>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted-foreground">{children}</div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="status">
      Couldn’t load the software.{" "}
      <button type="button" className="cursor-pointer text-primary" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
