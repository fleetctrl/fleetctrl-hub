"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Eye,
  Package,
  Terminal,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { StoredFile } from "@/features/files/ui";
import {
  useCreateApp,
  useCreateRelease,
  useUpdateRelease,
  type ReleaseRow,
} from "../../api";
import {
  invalidScript,
  phases,
  releaseDraft,
  ruleValid,
  scriptNames,
  toRelease,
  type Draft,
  type Phase,
  type Script,
} from "../../schemas/create-app";
import { AppIcon, FileSlot } from "./upload";
import { RuleList } from "./detection";
import { Assignments } from "./assignments";

const tabs = [
  { label: "App & package", short: "App", icon: Package },
  { label: "Scripts", short: "Scripts", icon: Terminal },
  { label: "Detection", short: "Detect", icon: Eye },
  { label: "Assignments", short: "Groups", icon: Users },
  { label: "Review", short: "Review", icon: ClipboardCheck },
];
const field = "grid min-w-0 gap-2 text-sm font-medium";
const pair = "grid gap-4 sm:grid-cols-2";
type Props = {
  appId?: string;
  auto?: boolean;
  release?: ReleaseRow | null;
  copies?: ReleaseRow[];
  loading?: boolean;
  onSaved?: () => void;
};

export function AppCreateForm(props: Props) {
  const router = useRouter();
  const { appId, release, copies, auto, onSaved } = props;
  const creating = !appId;
  const [draft, setDraft] = useState(() => releaseDraft(release, auto));
  const [name, setName] = useState("");
  const [publisher, setPublisher] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<{ file?: StoredFile; src?: string }>({});
  const [step, setStep] = useState(0);
  const [uploads, setUploads] = useState(0);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const fields = useRef<HTMLFieldSetElement>(null);
  const createApp = useCreateApp(),
    createRelease = useCreateRelease(),
    updateRelease = useUpdateRelease();
  const win = draft.type === "win32";
  const kind = win ? "Win32" : "WinGet";
  const version = draft.auto ? "Automatic updates" : draft.version;
  const source = win ? draft.binary?.name : draft.wingetId;
  const scripts = phases.filter(
    (key) => draft.scripts[key].file || draft.scripts[key].legacy,
  );
  const steps = win ? [0, 1, 2, 3, 4] : [0, 1, 3, 4];
  const issues = [
    creating && name.trim().length < 2
      ? "Enter an app name with at least two characters."
      : creating && publisher.trim().length < 2
        ? "Enter a publisher with at least two characters."
        : !source?.trim()
          ? win
            ? "Upload an installer archive."
            : "Enter the WinGet package ID."
          : win && (!draft.install.trim() || !draft.uninstall.trim())
            ? "Enter both installation commands."
            : !version.trim()
              ? "Enter a version or enable automatic updates."
              : "",
    scripts.some((key) => invalidScript(draft.scripts[key]))
      ? "Replace or remove user scripts and check script timeouts."
      : "",
    win && (!draft.rules.length || !draft.rules.every(ruleValid))
      ? "Add at least one valid detection rule and check existing rules."
      : "",
  ];
  const firstIssue = issues.findIndex(Boolean);
  const count = [
    null,
    scripts.length,
    draft.rules.length,
    draft.targets.length,
    null,
  ];
  const title = step === 0 && !creating ? "Package" : tabs[step].label;
  const submitLabel = creating
    ? "Create app"
    : release
      ? "Save changes"
      : "Create release";
  const next =
    step === 0 && !scripts.length
      ? win
        ? 2
        : 3
      : steps[steps.indexOf(step) + 1];
  function patch(data: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...data }));
  }
  function changeScript(key: Phase, data: Partial<Script>) {
    setDraft((d) => ({
      ...d,
      scripts: { ...d.scripts, [key]: { ...d.scripts[key], ...data } },
    }));
  }
  function busy(active: boolean) {
    setUploads((n) => n + (active ? 1 : -1));
  }
  function navigate(index: number) {
    setStep(index);
    if (!creating) {
      fields.current?.scrollTo(0, 0);
      return;
    }
    if (container.current && container.current.getBoundingClientRect().top < 0)
      container.current.scrollIntoView({ block: "start" });
  }
  async function save() {
    if (saving || uploads) return;
    if (firstIssue !== -1) {
      setShowErrors(true);
      navigate(firstIssue);
      return;
    }
    setSaving(true);
    try {
      const data = toRelease(draft);
      if (!appId) {
        await createApp({
          appInfo: {
            name: name.trim(),
            publisher: publisher.trim(),
            description: description.trim(),
            iconFileId: icon.file?.storageId,
          },
          release: {
            type: data.type,
            version: data.version,
            wingetId: data.wingetId,
            installBinary: data.installBinary,
            installScript: data.installScript,
            uninstallScript: data.uninstallScript,
            autoUpdate: draft.auto,
            uninstallPreviousVersion: data.uninstall_previous,
            allowMultipleVersions: false,
          },
          requirement: data.requirements,
          preScript: data.preScript,
          postScript: data.postScript,
          assignment: data.assignments,
          detection: { detections: data.detections },
        });
        toast.success("App created");
        router.push("/apps");
      } else {
        if (release) await updateRelease({ id: release.id, data });
        else await createRelease({ appId, ...data });
        toast.success(release ? "Release updated" : "Release created");
        onSaved?.();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save changes");
      setSaving(false);
    }
  }
  return (
    <div
      ref={container}
      className={
        creating
          ? "w-full max-w-5xl min-w-0 scroll-mt-20"
          : "flex min-h-0 flex-col"
      }
    >
      {creating && (
        <h1 className="mb-5 text-2xl font-semibold tracking-tight">New app</h1>
      )}
      <div
        className={
          creating
            ? "grid min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm lg:grid-cols-[210px_minmax(0,1fr)]"
            : "flex min-h-0 flex-col"
        }
      >
        <nav
          aria-label="App configuration"
          className={cn(
            "flex min-w-0 shrink-0 gap-1 border-b bg-muted/50 p-1.5",
            creating &&
              "lg:row-span-2 lg:block lg:border-r lg:border-b-0 lg:p-3",
          )}
        >
          {creating && (
            <div className="mx-1 mb-4 hidden items-center gap-2 border-b pt-2 pb-5 lg:flex">
              <AppIcon src={icon.src} />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">
                  {name || "Untitled app"}
                </div>
                <div className="truncate font-mono text-xs text-muted-foreground">
                  {kind} · {draft.auto ? "Auto" : draft.version || "No version"}
                </div>
              </div>
            </div>
          )}
          {steps.map((i) => {
            const t = tabs[i];
            return (
              <button
                key={i}
                type="button"
                aria-current={i === step ? "step" : undefined}
                disabled={saving}
                onClick={() => navigate(i)}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md py-2 text-[11px] font-medium hover:bg-accent",
                  creating
                    ? "lg:mb-1 lg:w-full lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:py-3 lg:text-sm"
                    : "sm:flex-row sm:gap-2 sm:text-sm",
                  i === step && "bg-accent text-accent-foreground",
                )}
              >
                <t.icon size={16} />
                <span className={creating ? "lg:hidden" : "sm:hidden"}>
                  {!creating && i === 0 ? "Package" : t.short}
                </span>
                <span
                  className={creating ? "hidden lg:inline" : "hidden sm:inline"}
                >
                  {!creating && i === 0 ? "Package" : t.label}
                </span>
                {creating && (
                  <span className="ml-auto hidden font-mono text-xs lg:inline">
                    {(showErrors || step === 4) && issues[i] ? (
                      <span className="text-warning">!</span>
                    ) : i === 0 && !issues[0] ? (
                      <Check size={14} className="text-success" />
                    ) : (
                      count[i] || ""
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <fieldset
          disabled={saving}
          ref={fields}
          className={cn(
            "min-w-0 p-4",
            creating
              ? "sm:p-7 lg:min-h-[470px]"
              : "h-[min(500px,65dvh)] min-h-0 overflow-y-auto overscroll-contain sm:p-6",
          )}
        >
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 mb-5 text-sm text-muted-foreground">
            {
              [
                "Choose how Windows devices install this app.",
                "Optional PowerShell scripts run as SYSTEM on the target device.",
                "Check files and registry keys to detect an installed app.",
                "Choose which groups receive this app.",
                "Check the package and group actions before saving.",
              ][step]
            }
          </p>
          <div hidden={step !== 0} className="space-y-4">
            {!release && appId && !!copies?.length && (
              <label className={field}>
                Copy settings from
                <select
                  disabled={!!uploads || props.loading}
                  className="rounded-md border bg-background p-2"
                  value=""
                  onChange={(e) => {
                    const copy = copies.find((c) => c.id === e.target.value);
                    if (copy)
                      setDraft({
                        ...releaseDraft(copy, auto),
                        disabled: false,
                        version: draft.version,
                      });
                  }}
                >
                  <option value="" disabled>
                    {props.loading ? "Loading…" : "Choose release"}
                  </option>
                  {copies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.version} · {c.installer_type}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {(["winget", "win32"] as const).map((type) => (
                <Button
                  key={type}
                  className="flex-1"
                  variant={draft.type === type ? "outline" : "ghost"}
                  disabled={!!uploads}
                  aria-pressed={draft.type === type}
                  onClick={() => patch({ type })}
                >
                  {type === "winget" ? (
                    <>
                      <Terminal />
                      WinGet
                    </>
                  ) : (
                    <>
                      <Package />
                      Win32 · ZIP
                    </>
                  )}
                </Button>
              ))}
            </div>
            {creating && (
              <>
                <div className={pair}>
                  <label className={field}>
                    App name
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Visual Studio Code"
                    />
                  </label>
                  <label className={field}>
                    Publisher
                    <Input
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      placeholder="Microsoft"
                    />
                  </label>
                </div>
                <FileSlot
                  kind="icon"
                  label="App icon · Optional"
                  {...icon}
                  onBusy={busy}
                  onChange={(file, src) => setIcon({ file, src })}
                />
              </>
            )}
            {win ? (
              <>
                <div className="space-y-2">
                  <h3 className="text-sm font-medium">Installer archive</h3>
                  <FileSlot
                    kind="zip"
                    label="Installer archive"
                    file={draft.binary}
                    onBusy={busy}
                    onChange={(binary) => patch({ binary })}
                  />
                </div>
                <div className={pair}>
                  <label className={field}>
                    Install command
                    <Input
                      className="font-mono"
                      value={draft.install}
                      onChange={(e) => patch({ install: e.target.value })}
                      placeholder="setup.exe /silent"
                    />
                  </label>
                  <label className={field}>
                    Uninstall command
                    <Input
                      className="font-mono"
                      value={draft.uninstall}
                      onChange={(e) => patch({ uninstall: e.target.value })}
                      placeholder="uninstall.exe /silent"
                    />
                  </label>
                </div>
              </>
            ) : (
              <label className={field}>
                WinGet package ID
                <Input
                  className="font-mono"
                  placeholder="Microsoft.VisualStudioCode"
                  value={draft.wingetId}
                  onChange={(e) => patch({ wingetId: e.target.value })}
                />
              </label>
            )}
            {creating ? (
              <label className="flex items-center gap-3 text-sm">
                <Switch
                  checked={draft.auto}
                  onCheckedChange={(v) => patch({ auto: v })}
                />
                Automatic updates
              </label>
            ) : (
              <label className="flex items-center gap-3 text-sm">
                <Switch
                  checked={draft.disabled}
                  onCheckedChange={(disabled) => patch({ disabled })}
                />
                Disable release
              </label>
            )}
            {!draft.auto && (
              <label className={field}>
                Version
                <Input
                  value={draft.version}
                  onChange={(e) => patch({ version: e.target.value })}
                  placeholder="1.0.0"
                />
              </label>
            )}
            {win && !draft.auto && (
              <label className="flex items-center gap-3 text-sm">
                <Switch
                  checked={draft.uninstallPrevious}
                  onCheckedChange={(v) => patch({ uninstallPrevious: v })}
                />
                Uninstall previous version
              </label>
            )}
            {creating && (
              <details>
                <summary className="cursor-pointer text-sm text-muted-foreground">
                  Description · Optional
                </summary>
                <Textarea
                  className="mt-2"
                  aria-label="Description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </details>
            )}
          </div>
          <div hidden={step !== 1} className="space-y-4">
            {phases.map((key) => {
              const s = draft.scripts[key];
              return (
                <div key={key} className="space-y-2">
                  <FileSlot
                    kind="script"
                    label={scriptNames[key]}
                    file={s.file}
                    onBusy={busy}
                    onChange={(file) =>
                      changeScript(key, {
                        file,
                        legacy: false,
                        timeout: s.timeout || 60,
                      })
                    }
                  />
                  {s.legacy && (
                    <p className="text-sm text-destructive">
                      This user script blocks installation. Replace or remove
                      it.
                      {!s.file && (
                        <Button
                          variant="link"
                          onClick={() => changeScript(key, { legacy: false })}
                        >
                          Remove
                        </Button>
                      )}
                    </p>
                  )}
                  {s.file && (
                    <label className="flex items-center justify-end gap-3 text-xs text-muted-foreground">
                      Timeout (seconds)
                      <Input
                        type="number"
                        min={1}
                        className="h-8 w-24"
                        value={s.timeout || ""}
                        onChange={(e) =>
                          changeScript(key, { timeout: Number(e.target.value) })
                        }
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          {step === 2 && (
            <RuleList
              rules={draft.rules}
              onChange={(rules) => patch({ rules })}
            />
          )}
          {step === 3 && (
            <Assignments
              targets={draft.targets}
              onChange={(targets) => patch({ targets })}
            />
          )}
          {step === 4 && (
            <div className="space-y-6">
              <div className="flex min-w-0 items-center gap-3">
                <AppIcon src={icon.src} />
                <div className="min-w-0 wrap-anywhere">
                  <div className="font-medium">
                    {creating ? name || "Untitled app" : kind + " release"}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {[
                      creating && publisher,
                      version,
                      draft.disabled && "Disabled",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              </div>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm wrap-anywhere">
                {description && (
                  <>
                    <dt>Description</dt>
                    <dd>{description}</dd>
                  </>
                )}
                <dt>{kind}</dt>
                <dd className="font-mono">{source || "—"}</dd>
                {win && (
                  <>
                    <dt>Install</dt>
                    <dd className="font-mono">{draft.install}</dd>
                    <dt>Uninstall</dt>
                    <dd className="font-mono">{draft.uninstall}</dd>
                    {draft.uninstallPrevious && !draft.auto && (
                      <>
                        <dt>Previous version</dt>
                        <dd>Uninstall</dd>
                      </>
                    )}
                  </>
                )}
              </dl>
              {scripts.length > 0 && (
                <div className="space-y-2 text-sm">
                  <h3 className="font-medium">Scripts · SYSTEM</h3>
                  {scripts.map((key) => (
                    <div
                      key={key}
                      className="flex flex-wrap justify-between gap-2"
                    >
                      {scriptNames[key]}
                      <span className="font-mono text-xs wrap-anywhere">
                        {draft.scripts[key].legacy
                          ? "User script — replace before saving"
                          : draft.scripts[key].file?.name +
                            " · " +
                            draft.scripts[key].timeout +
                            "s"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {win && <RuleList rules={draft.rules} />}
              <Assignments targets={draft.targets} />
            </div>
          )}
          {((step === 4 && firstIssue >= 0) ||
            (showErrors && issues[step])) && (
            <p className="mt-4 text-sm text-destructive" role="alert">
              {issues[step === 4 ? firstIssue : step]}
            </p>
          )}
        </fieldset>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t p-4 sm:px-6">
          {uploads > 0 && (
            <span className="mr-auto text-sm text-muted-foreground">
              Uploading…
            </span>
          )}
          {step !== 0 && (
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() =>
                navigate(
                  step === (win ? 2 : 3) && !scripts.length
                    ? 0
                    : steps[steps.indexOf(step) - 1],
                )
              }
            >
              Back
            </Button>
          )}
          {step === 4 ? (
            <Button disabled={saving || !!uploads} onClick={() => void save()}>
              {saving
                ? "Saving…"
                : firstIssue !== -1
                  ? "Fix missing fields"
                  : submitLabel}
            </Button>
          ) : (
            <Button onClick={() => navigate(next)}>
              {next === 4 ? "Review" : next === 3 ? "Assignments" : "Continue"}
              <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
