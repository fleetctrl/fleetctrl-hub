"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Github, RefreshCw, ArrowUpRight, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useStaticGroups, useDynamicGroups } from "@/features/groups/ui";
import type { RolloutApi } from "../api";
import { Confirmation, type Decision } from "./confirmation";

type Option = { id: string; name: string; disabled?: boolean };
function Choice({
  label,
  items,
  value,
  change,
}: {
  label: string;
  items: Option[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={change}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue placeholder={"Choose " + label.toLowerCase()} />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.id} value={i.id} disabled={i.disabled}>
              {i.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ImportRelease({ api }: { api: RolloutApi }) {
  const [open, toggle] = useState(false),
    [tag, select] = useState(""),
    [busy, setBusy] = useState(false);
  const { github, download } = api;
  const asset = github.data?.find((r) => r.tag === tag);
  async function submit() {
    setBusy(true);
    try {
      await download(tag);
      toast.success(tag + " added to releases");
      toggle(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        onClick={() => {
          toggle(true);
          select("");
          void github.refetch();
        }}
      >
        <Github />
        Import from GitHub
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) toggle(v);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import from GitHub</DialogTitle>
            <DialogDescription>
              Add a Windows MSI to your release library. Importing alone does not start a rollout.
            </DialogDescription>
          </DialogHeader>
          {github.isFetching ? (
            <p>Checking releases…</p>
          ) : github.error ? (
            <p role="alert" className="text-sm text-destructive">
              {github.error.message}
            </p>
          ) : github.data?.length ? (
            <Choice
              label="Release"
              items={github.data.map((r) => ({
                id: r.tag,
                name:
                  r.tag +
                  (r.prerelease || r.version.includes("-") ? " · Pre-release" : "") +
                  " · " +
                  (r.size / 1048576).toFixed(1) +
                  " MB",
              }))}
              value={tag}
              change={select}
            />
          ) : (
            <p>No MSI releases available.</p>
          )}
          {asset && (
            <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">
              {asset.notes || asset.name}
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" asChild>
              <a
                href="https://github.com/fleetctrl/fleetctrl-client/releases"
                target="_blank"
                rel="noopener noreferrer"
              >
                View releases <ArrowUpRight />
              </a>
            </Button>
            <Button
              disabled={!asset || busy || github.isFetching || !!github.error}
              onClick={() => void submit()}
            >
              {busy ? "Importing…" : "Import MSI"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Settings({
  api,
  versions,
  pilot,
  setPilot,
}: {
  api: RolloutApi;
  versions: Option[];
  pilot: string | null;
  setPilot: (id: string | null) => void;
}) {
  const groups = useStaticGroups(),
    dynamic = useDynamicGroups();
  const { policy, configure, progress } = api;
  const [editing, edit] = useState(false),
    [decision, confirm] = useState<Decision | null>(null);
  const [group, select] = useState(""),
    [automatic, auto] = useState(false),
    [busy, setBusy] = useState(false);
  const items = [
    ...(groups ?? []).map((g) => ({ ...g, key: "s" + g.id })),
    ...(dynamic ?? []).map((g) => ({ ...g, key: "d" + g.id })),
  ];
  const selected = items.find((g) => g.key === group);
  const configured = items.find((g) => g.key === (policy?.dynamic ? "d" : "s") + policy?.groupId);
  const run = progress.data?.run;
  const manual = pilot !== null;
  const release = versions.find((v) => v.id === pilot);
  const close = () => {
    edit(false);
    setPilot(null);
    select("");
    auto(false);
  };
  async function save() {
    if (!selected) return;
    setBusy(true);
    const target = { groupId: selected.id, dynamic: group.startsWith("d") };
    try {
      if (manual && release) await api.start({ ...target, updateId: release.id, automatic });
      else if (!manual) await configure({ ...target, enabled: true });
      toast.success(manual ? "Pilot started" : "Automatic updates enabled");
      close();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start updates");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
        <RefreshCw className="size-4 text-primary" />
        <div className="min-w-0 basis-[calc(100%-2rem)] text-sm md:flex-[1_1_16rem]">
          <div className="flex items-center gap-2 font-medium">
            Automatic updates{" "}
            <span className={policy ? "text-success" : "text-muted-foreground"}>
              {policy === undefined ? "" : policy ? "On" : "Off"}
            </span>
          </div>
          <p className="break-words text-xs text-muted-foreground">
            {policy
              ? "GitHub stable → " +
                (configured?.displayName ?? "Pilot") +
                " → Fleet · " +
                (policy.checkedAt
                  ? "Last checked " + new Date(policy.checkedAt).toLocaleString()
                  : "First check within 5 minutes")
              : run
                ? "End the current rollout to enable recurring updates."
                : "Test new stable GitHub releases on a pilot group before updating the fleet."}
          </p>
          {policy?.error && (
            <p role="alert" className="text-xs text-destructive">
              {policy.error}
            </p>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!!run || policy === undefined || busy}
          onClick={() => {
            select(configured?.key ?? "");
            edit(true);
          }}
        >
          {policy ? "Edit pilot" : "Configure"}
        </Button>
        {policy && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              confirm({
                title: "Turn off automatic updates?",
                description:
                  "GitHub checks and any automatic rollout will stop. Installed versions stay in place.",
                label: "Turn off",
                danger: true,
                success: "Automatic updates disabled",
                apply: () => configure({ enabled: false }),
              })
            }
          >
            Turn off
          </Button>
        )}
        {!policy && !run && versions.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => setPilot(versions[0].id)}>
            <FlaskConical />
            Start pilot
          </Button>
        )}
      </section>
      <Confirmation decision={decision} close={() => confirm(null)} />
      <Dialog
        open={editing || manual}
        onOpenChange={(open) => {
          if (!open && !busy) close();
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{manual ? "Start a pilot" : "Automatic updates"}</DialogTitle>
            <DialogDescription>
              {manual
                ? "Test one release with a fixed group of computers."
                : "Hub checks GitHub hourly for new stable MSI releases and starts a pilot automatically. Pre-releases are excluded."}
            </DialogDescription>
          </DialogHeader>
          {manual && <Choice label="Version" value={pilot} change={setPilot} items={versions} />}
          <Choice
            label="Pilot group"
            value={group}
            change={select}
            items={items.map((g) => ({
              id: g.key,
              name:
                g.displayName +
                (g.key.startsWith("d") ? " · Dynamic" : "") +
                " · " +
                g.memberCount +
                " PCs",
              disabled: !g.memberCount,
            }))}
          />
          {!items.some((g) => g.memberCount > 0) && groups && dynamic && (
            <p className="text-sm text-warning">Add computers to a group before starting a pilot.</p>
          )}
          {manual && (
            <Label className="flex items-center gap-2">
              <Switch checked={automatic} onCheckedChange={auto} />
              Advance automatically
            </Label>
          )}
          {(!manual || automatic) && (
            <div className="space-y-2 rounded-md bg-muted p-4 text-sm">
              <strong>Pilot → 25% of fleet → All computers</strong>
              <p>
                Each wave waits at least 24 hours for 98% of computers that checked in to update.
                If none check in, the wave waits. A reported failure pauses the rollout.
              </p>
              {!manual && (
                <p>
                  Successful releases become stable for new enrollments. Future releases follow the same
                  policy.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button
              disabled={busy || !selected?.memberCount || (manual && !release) || !!run}
              onClick={() => void save()}
            >
              {busy
                ? "Saving…"
                : manual
                  ? "Start pilot"
                  : policy
                    ? "Save changes"
                    : "Enable automatic updates"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
