import { useState } from "react";
import { Blocks, FileSearch, Pencil, Plus, X } from "lucide-react";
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
import { operators, ruleValid, type Rule } from "../../schemas/create-app";

export function RuleList({
  rules,
  onChange,
}: {
  rules: Rule[];
  onChange?: (rules: Rule[]) => void;
}) {
  const [index, setIndex] = useState<number>();
  const [rule, setRule] = useState<Rule>({
    type: "file",
    path: "",
    operator: "exists",
    value: "",
  });
  function open(i: number) {
    setIndex(i);
    setRule(
      rules[i] ?? { type: "file", path: "", operator: "exists", value: "" },
    );
  }
  const registry = rule.type === "registry";
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          Detection rules · {rules.length}
        </h3>
        {onChange && (
          <Button onClick={() => open(rules.length)} size="sm">
            <Plus />
            Add rule
          </Button>
        )}
      </div>
      {!rules.length ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Add at least one rule for a Win32 package.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rules.map((r, i) => {
            const Icon = r.type === "file" ? FileSearch : Blocks;
            return (
              <li key={i} className="flex items-center gap-2 p-3 text-sm">
                <span className="hidden rounded-md bg-muted p-2 text-primary sm:block">
                  <Icon size={18} />
                </span>
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <strong className="mr-2 font-medium capitalize">
                    {r.type}
                  </strong>
                  <span className="text-primary">
                    {operators[r.operator as keyof typeof operators] ??
                      r.operator}{" "}
                    {r.operator !== "exists" && r.value}
                  </span>
                  <div className="mt-1 font-mono text-xs text-muted-foreground">
                    {r.path}
                  </div>
                </div>
                {onChange && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={"Edit rule " + (i + 1)}
                      onClick={() => open(i)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={"Remove rule " + (i + 1)}
                      onClick={() => onChange(rules.filter((_, j) => j !== i))}
                    >
                      <X />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog
        open={index !== undefined}
        onOpenChange={(v) => {
          if (!v) setIndex(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {index === rules.length ? "Add" : "Edit"} detection rule
            </DialogTitle>
            <DialogDescription>
              Check a file or registry key on the device.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            {(["file", "registry"] as const).map((type) => (
              <Button
                className="flex-1 capitalize"
                variant={rule.type === type ? "outline" : "ghost"}
                key={type}
                aria-pressed={type === rule.type}
                onClick={() =>
                  setRule({
                    ...rule,
                    type,
                    operator:
                      type === "file" && rule.operator === "string"
                        ? "exists"
                        : rule.operator,
                  })
                }
              >
                {type}
              </Button>
            ))}
          </div>
          <label className="grid gap-2 text-sm">
            {registry
              ? rule.operator === "exists"
                ? "Registry key"
                : "Registry path including value name"
              : "File path"}
            <Input
              className="font-mono"
              value={rule.path}
              onChange={(e) => setRule({ ...rule, path: e.target.value })}
              placeholder={
                registry
                  ? "HKLM\\SOFTWARE\\Example"
                  : "C:\\Program Files\\Example\\App.exe"
              }
            />
          </label>
          <label className="grid gap-2 text-sm">
            Condition
            <select
              className="rounded-md border bg-background p-2"
              value={rule.operator}
              onChange={(e) => setRule({ ...rule, operator: e.target.value })}
            >
              {Object.entries(operators)
                .filter(([k]) => registry || k !== "string")
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          {rule.operator !== "exists" && (
            <label className="grid gap-2 text-sm">
              {rule.operator === "string" ? "Expected string" : "Version"}
              <Input
                value={rule.value}
                onChange={(e) => setRule({ ...rule, value: e.target.value })}
              />
            </label>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIndex(undefined)}>
              Cancel
            </Button>
            <Button
              disabled={!ruleValid(rule)}
              onClick={() => {
                if (index === undefined) return;
                const next = [...rules];
                next[index] = rule;
                onChange?.(next);
                setIndex(undefined);
              }}
            >
              {index === rules.length ? "Add rule" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
