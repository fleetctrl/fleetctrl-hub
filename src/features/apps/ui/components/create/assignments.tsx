import { useState } from "react";
import {
  Ban,
  Download,
  Info,
  Monitor,
  Network,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useStaticGroups, useDynamicGroups } from "@/features/groups/ui";
import { cn } from "@/lib/utils";
import { useAssignmentPreview } from "../../api";
import { assignments, type Target } from "../../schemas/create-app";

const actions = ["Install", "Uninstall", "Exclude"] as const;
type Action = (typeof actions)[number];
const icons = { Install: Download, Uninstall: Trash2, Exclude: Ban };
const colors = {
  Install: "text-success bg-success/10",
  Uninstall: "text-destructive bg-destructive/10",
  Exclude: "text-muted-foreground bg-muted",
};
function applyAction(
  group: Pick<Target, "groupId" | "groupType">,
  action: Action,
): Target {
  return {
    groupId: group.groupId,
    groupType: group.groupType,
    action: action === "Uninstall" ? "uninstall" : "install",
    mode: action === "Exclude" ? "exclude" : "include",
  };
}
function actionOf(t: Target): Action {
  return t.mode === "exclude"
    ? "Exclude"
    : t.action === "uninstall"
      ? "Uninstall"
      : "Install";
}
function key(g: Pick<Target, "groupId" | "groupType">) {
  return g.groupType + "/" + g.groupId;
}

function Impact({ targets }: { targets: Target[] }) {
  const { data, error } = useAssignmentPreview(assignments(targets));
  if (!data)
    return (
      <p className="text-sm text-muted-foreground">
        {error ? "Device preview unavailable." : "Counting devices…"}
      </p>
    );
  const counts = [
    { name: "Install", value: data.install, color: "bg-success" },
    { name: "Uninstall", value: data.uninstall, color: "bg-destructive" },
    { name: "Excluded", value: data.excluded, color: "bg-muted-foreground" },
    { name: "Overlap", value: data.overlap, color: "bg-warning" },
  ];
  const total = counts.reduce((sum, c) => sum + c.value, 0);
  return (
    <div className="mt-6 space-y-3 text-sm" aria-live="polite">
      <div className="flex items-center justify-between">
        <strong className="font-medium">Device preview</strong>
        <span className="font-mono text-xs text-muted-foreground">
          {total} unique
        </span>
      </div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted">
        {counts
          .filter((c) => c.value)
          .map((c) => (
            <div key={c.name} className={c.color} style={{ flex: c.value }} />
          ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {counts
          .filter((c) => c.name !== "Overlap" || c.value)
          .map((c) => (
            <span key={c.name} className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", c.color)} />
              <b>{c.value}</b> {c.name}
            </span>
          ))}
      </div>
      {!!data.overlap && (
        <p className="text-warning">
          Some devices match both install and uninstall groups. Review the
          overlap before saving.
        </p>
      )}
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info size={15} className="shrink-0" />
        Exclusions override both actions. An excluded device keeps its current
        installation.
      </p>
    </div>
  );
}

export function Assignments({
  targets,
  onChange,
}: {
  targets: Target[];
  onChange?: (targets: Target[]) => void;
}) {
  const statics = useStaticGroups(),
    dynamics = useDynamicGroups();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<Action>("Install");
  const groups = [
    ...(statics ?? []).map((g) => ({
      ...g,
      groupId: g.id,
      groupType: "static" as const,
    })),
    ...(dynamics ?? []).map((g) => ({
      ...g,
      groupId: g.id,
      groupType: "dynamic" as const,
    })),
  ];
  const byId = new Map(groups.map((g) => [key(g), g]));
  const used = new Set(targets.map(key));
  const available = groups.filter((g) => !used.has(key(g)));
  const matches = available.filter((g) =>
    (g.displayName + " " + g.groupType)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const picked = available.filter((g) => selected.includes(key(g)));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          Assigned groups · {targets.length}
        </h3>
        {onChange && (
          <Button
            size="sm"
            onClick={() => {
              setAction("Install");
              setSelected([]);
              setSearch("");
              setOpen(true);
            }}
          >
            <Plus />
            Add groups
          </Button>
        )}
      </div>
      {targets.length ? (
        <ul className="divide-y rounded-lg border">
          {targets.map((target, i) => {
            const group = byId.get(key(target));
            const name =
              group?.displayName ??
              (statics && dynamics ? "Unavailable group" : "Loading…");
            const Icon = target.groupType === "static" ? Monitor : Network;
            const current = actionOf(target),
              ActionIcon = icons[current];
            return (
              <li
                key={key(target)}
                className="flex flex-wrap items-center gap-2 p-3 text-sm sm:gap-3"
              >
                <span className="hidden rounded-md bg-muted p-2 text-muted-foreground sm:block">
                  <Icon size={18} />
                </span>
                <div className="min-w-20 flex-1 wrap-anywhere">
                  <div className="font-medium">{name}</div>
                  <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                    <span className="capitalize">{target.groupType}</span>
                    {group && " · " + group.memberCount + " devices"}
                  </div>
                </div>
                <div
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium",
                    colors[current],
                  )}
                >
                  <ActionIcon size={15} className="hidden sm:block" />
                  {onChange ? (
                    <select
                      aria-label={name + " action"}
                      value={current}
                      className="cursor-pointer bg-transparent"
                      onChange={(e) =>
                        onChange(
                          targets.map((t, j) =>
                            i === j
                              ? applyAction(t, e.target.value as Action)
                              : t,
                          ),
                        )
                      }
                    >
                      {actions.map((a) => (
                        <option className="bg-card text-foreground" key={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  ) : (
                    current
                  )}
                </div>
                {onChange && (
                  <Button
                    className="size-7 text-muted-foreground"
                    aria-label={"Remove " + name}
                    variant="ghost"
                    size="icon"
                    onClick={() => onChange(targets.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No groups assigned. You can assign this app later.
        </div>
      )}
      {!!targets.length && <Impact targets={targets} />}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add groups</DialogTitle>
            <DialogDescription>
              Choose an action and select one or more groups.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {actions.map((a) => {
              const Icon = icons[a];
              return (
                <Button
                  key={a}
                  className="min-w-0 flex-1 px-1 text-xs sm:text-sm"
                  size="sm"
                  variant={a === action ? "outline" : "ghost"}
                  aria-pressed={a === action}
                  onClick={() => setAction(a)}
                >
                  <Icon className="hidden sm:block" />
                  {a}
                </Button>
              );
            })}
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              autoFocus
              aria-label="Search groups"
              placeholder="Search groups…"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="max-h-[40dvh] divide-y overflow-auto rounded-lg border">
            {!matches.length && (
              <p className="p-5 text-center text-sm text-muted-foreground">
                {!statics || !dynamics
                  ? "Loading…"
                  : available.length
                    ? "No matching groups."
                    : groups.length
                      ? "All groups are assigned."
                      : "Create a group first."}
              </p>
            )}
            {matches.map((g) => (
              <label
                key={key(g)}
                className="flex cursor-pointer items-center gap-3 p-3 hover:bg-muted has-checked:bg-accent"
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={selected.includes(key(g))}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, key(g)]
                        : selected.filter((id) => id !== key(g)),
                    )
                  }
                />
                <span className="min-w-0 text-sm wrap-anywhere">
                  {g.displayName}
                  <span className="block font-mono text-xs text-muted-foreground">
                    {g.groupType} · {g.memberCount} devices
                  </span>
                </span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <span className="mr-auto self-center text-sm text-muted-foreground">
              {picked.length} selected
            </span>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!picked.length}
              onClick={() => {
                onChange?.([
                  ...targets,
                  ...picked.map((g) => applyAction(g, action)),
                ]);
                setOpen(false);
              }}
            >
              Add groups
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
