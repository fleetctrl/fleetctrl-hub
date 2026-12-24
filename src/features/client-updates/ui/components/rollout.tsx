"use client";
import { useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Download,
  Pause,
  Play,
  Square,
  Timer,
  LoaderCircle,
  Monitor,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Progress, RolloutApi } from "../api";
import { Confirmation, type Decision } from "./confirmation";

const states = [
  { key: "installed", label: "Installed", color: "bg-success", icon: CircleCheck },
  { key: "downloading", label: "Downloading", color: "bg-chart-2", icon: Download },
  { key: "installing", label: "Installing", color: "bg-chart-5", icon: LoaderCircle },
  { key: "pending", label: "Waiting", color: "bg-border", icon: Timer },
  { key: "failed", label: "Failed", color: "bg-destructive", icon: CircleAlert },
];
function category(status: string) {
  return status === "offline" ? "pending" : status;
}
const waves = ["Pilot", "First wave", "Remaining computers"];
const time = (at?: number | null) =>
  at ? new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

function Controls({
  run,
  control,
}: {
  run: NonNullable<Progress["run"]>;
  control: RolloutApi["control"];
}) {
  const [decision, confirm] = useState<Decision | null>(null);
  const apply = (action: "pause" | "resume" | "advance" | "stop") => () =>
    control({ id: run.id, wave: run.wave, action });
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() =>
          confirm(
            run.paused
              ? {
                  title: "Resume rollout?",
                  description:
                    "Computers can retry the update. The 24-hour observation period starts again.",
                  label: "Resume",
                  success: "Rollout resumed",
                  apply: apply("resume"),
                }
              : {
                  title: "Pause rollout?",
                  description: "New offers will stop. Installations already in progress may finish.",
                  label: "Pause",
                  success: "Rollout paused",
                  apply: apply("pause"),
                },
          )
        }
      >
        {run.paused ? <Play /> : <Pause />}
        {run.paused ? "Resume" : "Pause"}
      </Button>
      {!run.managed && run.wave < 2 && (
        <Button
          size="sm"
          disabled={run.paused}
          onClick={() =>
            confirm({
              title: "Advance to the next wave?",
              description: "This immediately expands the rollout without waiting for health checks.",
              label: "Advance now",
              success: "Next wave started",
              apply: apply("advance"),
            })
          }
        >
          Advance now <ArrowRight />
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={() =>
          confirm({
            title: "End rollout?",
            description:
              (run.managed ? "Automatic updates will be turned off. " : "") +
              "Installed versions stay in place. Stable remains unchanged.",
            label: "End rollout",
            success: "Rollout ended",
            danger: true,
            apply: apply("stop"),
          })
        }
      >
        <Square />
        End rollout
      </Button>
      <Confirmation decision={decision} close={() => confirm(null)} />
    </div>
  );
}

export function Overview({
  data,
  control,
  show,
  stable,
}: {
  data: Progress;
  control: RolloutApi["control"];
  show: (filter: string) => void;
  stable?: string;
}) {
  const { run, version, devices } = data;
  const counts = states.map((s) => ({
    ...s,
    count: devices.filter((d) => category(d.status) === s.key).length,
  }));
  const total = devices.length,
    installed = counts[0].count;
  const percentage = total
    ? Math.min(installed === total ? 100 : 99, Math.round((installed * 100) / total))
    : 0;
  return (
    <section className="overflow-hidden rounded-lg border bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
            <Monitor className="size-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-tight">{version}</h2>
              <span
                className={cn(
                  "rounded px-2 py-0.5 text-xs font-medium",
                  run?.paused
                    ? "bg-warning/10 text-warning"
                    : run
                      ? "bg-accent text-accent-foreground"
                      : "bg-success/10 text-success",
                )}
              >
                {run?.paused ? "Paused" : run ? "Rolling out" : "Stable"}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {run
                ? waves[run.wave] +
                  " · " +
                  (run.automatic ? "Automatic" : "Manual") +
                  " · Stable " +
                  (stable ?? "not set")
                : "Windows client · All enrolled computers"}
            </p>
          </div>
        </div>
        {run && <Controls run={run} control={control} />}
      </div>
      {run?.paused && (
        <p role="status" className="mx-5 mb-4 rounded-md bg-warning/10 p-3 text-sm text-warning">
          New offers are paused. Review failed installations before resuming.
        </p>
      )}
      <div className="px-5 pb-4">
        <div className="mb-2 flex items-baseline justify-between gap-2 text-sm">
          <span>
            <strong className="tabular-nums">
              {installed} of {total}
            </strong>{" "}
            computers updated
          </span>
          <strong className="tabular-nums">{total ? percentage + "%" : "—"}</strong>
        </div>
        <div aria-hidden className="flex h-2.5 gap-px overflow-hidden rounded-full bg-muted">
          {counts
            .filter((s) => s.count)
            .map((s) => (
              <div key={s.key} className={s.color} style={{ flex: s.count }} />
            ))}
        </div>
      </div>
      <div className="grid grid-cols-2 border-t lg:grid-cols-6 sm:grid-cols-3 sm:divide-x">
        {[
          ...counts,
          {
            key: "offline",
            label: "Offline",
            color: "bg-muted-foreground",
            count: devices.filter((d) => !d.online).length,
          },
        ].map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => show(s.key)}
            className="group flex cursor-pointer items-center justify-between gap-1 px-4 py-3 text-left hover:bg-muted focus-visible:outline-ring"
          >
            <span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={cn("size-2 rounded-full", s.color)} />
                {s.label}
              </span>
              <span
                className={cn(
                  "mt-1 block text-xl font-semibold tabular-nums",
                  s.key === "failed" && s.count > 0 && "text-destructive",
                )}
              >
                {s.count}
              </span>
            </span>
            <ArrowRight className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </button>
        ))}
      </div>
      {run?.automatic && !run.paused && (
        <p className="border-t bg-muted/50 px-5 py-3 text-xs text-muted-foreground">
          {data.wave.participants
            ? `${data.wave.installed} of ${data.wave.participants} checked-in computers updated this wave · 98% required`
            : "Waiting for the first computer to check in this wave"}
          {data.wave.waiting > 0 && ` · ${data.wave.waiting} waiting for connection`}
          {" · "}Review from {time((run.resumedAt ?? run.since) + 86400000)}
        </p>
      )}
    </section>
  );
}

export function DeviceList({
  data,
  filter,
  setFilter,
}: {
  data: Progress;
  filter: string;
  setFilter: (v: string) => void;
}) {
  const [query, search] = useState("");
  const [limit, setLimit] = useState(50);
  const devices = data.devices.filter(
    (d) =>
      (filter === "all" || (filter === "offline" ? !d.online : category(d.status) === filter)) &&
      d.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search computers"
          className="w-full sm:max-w-xs"
          placeholder="Search computers"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Filter computers"
          className="h-9 rounded-sm border bg-card px-3 text-sm"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          {states.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
          <option value="offline">Offline</option>
        </select>
        <span className="ml-auto text-xs text-muted-foreground">{devices.length} computers</span>
      </div>
      <div className="divide-y rounded-lg border text-sm">
        {!devices.length && (
          <p className="p-8 text-center text-muted-foreground">No matching computers</p>
        )}
        {devices.slice(0, limit).map((d) => {
          const s = states.find((s) => s.key === category(d.status)) ?? states[3];
          return (
            <div key={d.id} className="grid gap-2 p-4 sm:grid-cols-[1fr_1fr_1.5fr]">
              <div className="min-w-0">
                <p className="truncate font-medium">{d.name}</p>
                <p className="text-xs text-muted-foreground">
                  {d.online ? "Online" : "Offline"} · {d.version || "Version unknown"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <s.icon
                  className={cn(
                    "size-4",
                    s.key === "failed"
                      ? "text-destructive"
                      : s.key === "installed"
                        ? "text-success"
                        : "text-muted-foreground",
                  )}
                />
                {data.run && d.wave === data.run.wave && !d.checkedIn ? "Waiting for connection" : s.label}
              </div>
              <div className="text-xs text-muted-foreground">
                <p>Last report · {time(d.at)}</p>
                {d.retryAt && <p>Next retry · {time(d.retryAt)}</p>}
              </div>
              {d.message && (
                <p className="break-all text-xs text-destructive sm:col-span-3">{d.message}</p>
              )}
            </div>
          );
        })}
        {devices.length > limit && (
          <Button variant="ghost" onClick={() => setLimit(limit + 50)}>
            Load more
          </Button>
        )}
      </div>
    </div>
  );
}
