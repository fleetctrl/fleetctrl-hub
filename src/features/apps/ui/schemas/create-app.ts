import { z } from "zod";
import type { ReleaseInput, StoredFileInput } from "../../contract";
import type { ReleaseRow } from "../api";

export const scriptNames = {
  requirement: "Requirement check",
  pre: "Before installation",
  post: "After installation",
};
export const phases = ["requirement", "pre", "post"] as const;
export type Phase = (typeof phases)[number];
export const operators = {
  exists: "Exists",
  version_equal: "Version =",
  version_equal_or_higher: "Version ≥",
  version_equal_or_lower: "Version ≤",
  version_higher: "Version >",
  version_lower: "Version <",
  string: "String equals",
};
export type Rule = {
  type: "file" | "registry";
  path: string;
  operator: string;
  value: string;
};
export type Target = ReleaseInput["assignments"]["installGroups"][number] & {
  action: "install" | "uninstall";
};
export type Script = {
  file?: StoredFileInput;
  timeout: number;
  legacy?: boolean;
};
export type Draft = {
  type: ReleaseInput["type"];
  version: string;
  auto: boolean;
  disabled: boolean;
  uninstallPrevious: boolean;
  wingetId: string;
  binary?: StoredFileInput;
  install: string;
  uninstall: string;
  scripts: Record<Phase, Script>;
  rules: Rule[];
  targets: Target[];
};
const configSchema = z.object({
  path: z.string().optional(),
  operator: z.string().optional(),
  value: z.string().optional(),
  registryKey: z.string().optional(),
  fileType: z.string().optional(),
  registryType: z.string().optional(),
  fileTypeValue: z.string().optional(),
  registryTypeValue: z.string().optional(),
});
export function releaseDraft(row?: ReleaseRow | null, auto = false): Draft {
  const archive = row?.win32_releases[0];
  const script = (phase: Phase): Script => {
    const item =
      phase === "requirement"
        ? row?.release_requirements[0]
        : row?.release_scripts.find((s) => s.phase === phase);
    return {
      timeout: item?.timeout_seconds ?? 60,
      legacy: !!item && !item.run_as_system,
      file: item?.storage_id
        ? {
            storageId: item.storage_id,
            name: item.script_name,
            hash: item.hash,
            size: item.byte_size ?? 0,
            type: "text/plain",
          }
        : undefined,
    };
  };
  const targets = (kind: Target["groupType"]) => {
    const groups =
      kind === "static"
        ? row?.computer_group_releases
        : row?.dynamic_group_releases;
    return (groups ?? []).map((g) => ({
      groupId: g.group_id,
      groupType: kind,
      action: g.action,
      mode: g.assign_type,
    }));
  };
  return {
    type: row?.installer_type ?? "winget",
    version: row?.version === "latest" ? "" : (row?.version ?? ""),
    auto,
    disabled: !!row?.disabled_at,
    uninstallPrevious: row?.uninstall_previous ?? false,
    wingetId: row?.winget_releases[0]?.winget_id ?? "",
    binary: archive
      ? {
          storageId: archive.install_binary_storage_id,
          name: archive.installer_name,
          hash: archive.hash,
          size: archive.install_binary_size ?? 0,
          type: "application/zip",
        }
      : undefined,
    install: archive?.install_script ?? "",
    uninstall: archive?.uninstall_script ?? "",
    scripts: {
      requirement: script("requirement"),
      pre: script("pre"),
      post: script("post"),
    },
    targets: [...targets("static"), ...targets("dynamic")],
    rules: (row?.detections ?? []).map((rule) => {
      const c = configSchema.safeParse(rule.config).data ?? {};
      return {
        type: rule.type,
        path: c.path || c.registryKey || "",
        operator: c.operator || c.fileType || c.registryType || "exists",
        value: c.value ?? c.fileTypeValue ?? c.registryTypeValue ?? "",
      };
    }),
  };
}
export function assignments(targets: Target[]): ReleaseInput["assignments"] {
  const group = (action: Target["action"]) =>
    targets
      .filter((t) => t.action === action)
      .map(({ groupId, groupType, mode }) => ({ groupId, groupType, mode }));
  return {
    installGroups: group("install"),
    uninstallGroups: group("uninstall"),
  };
}
export function invalidScript(s: Script) {
  return (
    s.legacy || (!!s.file && (!Number.isInteger(s.timeout) || s.timeout < 1))
  );
}
export function ruleValid(rule: Rule) {
  return (
    !!rule.path.trim() &&
    Object.hasOwn(operators, rule.operator) &&
    !(rule.type === "file" && rule.operator === "string") &&
    (rule.operator === "exists" || !!rule.value.trim())
  );
}
export function toRelease(d: Draft): ReleaseInput {
  const win = d.type === "win32";
  const script = (s: Script) => {
    if (invalidScript(s))
      throw new Error(
        "Replace or remove legacy user scripts and check the timeout.",
      );
    return s.file
      ? {
          scriptBinary: s.file,
          engine: "powershell" as const,
          timeout: s.timeout,
          runAsSystem: true as const,
        }
      : null;
  };
  const req = d.scripts.requirement;
  if (invalidScript(req)) throw new Error("Check the requirement script.");
  return {
    type: d.type,
    version: d.auto ? undefined : d.version.trim(),
    disabled: d.disabled,
    uninstall_previous: win && !d.auto && d.uninstallPrevious,
    wingetId: win ? undefined : d.wingetId.trim(),
    installBinary: win ? d.binary : undefined,
    installScript: win ? d.install : undefined,
    uninstallScript: win ? d.uninstall : undefined,
    requirements: req.file
      ? {
          requirementScriptBinary: req.file,
          timeout: req.timeout,
          runAsSystem: true,
        }
      : null,
    preScript: script(d.scripts.pre),
    postScript: script(d.scripts.post),
    assignments: assignments(d.targets),
    detections: win
      ? d.rules.map(({ type, path, operator, value }) =>
          type === "file"
            ? {
                type,
                path: path.trim(),
                fileType: operator,
                fileTypeValue: operator === "exists" ? undefined : value,
              }
            : {
                type,
                registryKey: path.trim(),
                registryType: operator,
                registryTypeValue: operator === "exists" ? undefined : value,
              },
        )
      : [],
  };
}
