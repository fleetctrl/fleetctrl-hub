"use client";
import { useState } from "react";
import { ChevronRight, Copy, Package } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useClientUpdatesPaginated } from "../api";
import ClientRowOptions from "./client-row-options";

export function Releases({
  candidate,
  eligible,
  start,
  locked,
}: {
  locked: boolean;
  candidate?: string;
  eligible: Set<string>;
  start: (id: string) => void;
}) {
  const query = useClientUpdatesPaginated({ initialNumItems: 50 });
  const [expanded, expand] = useState<string | null>(null);
  if (query.isLoading && !query.results.length)
    return <p className="animate-appear p-6 text-center text-muted-foreground">Loading releases…</p>;
  if (!query.results.length)
    return (
      <div className="rounded-lg border border-dashed p-10 text-center">
        <Package className="mx-auto mb-3 size-8 text-muted-foreground" />
        <h2 className="font-semibold">Add your first Windows release</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Import a release from GitHub or upload a signed MSI to get started.
        </p>
      </div>
    );
  const grid =
    "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 sm:px-4 md:grid-cols-[minmax(155px,1fr)_minmax(120px,2fr)_95px_120px_36px]";
  return (
    <div className="divide-y rounded-lg border text-sm">
      <div className={cn(grid, "rounded-t-lg bg-muted py-2 text-xs font-medium text-muted-foreground")}>
        <span>Version</span>
        <span className="hidden md:block">Package</span>
        <span>Size</span>
        <span className="hidden md:block">Uploaded</span>
        <span className="w-9" />
      </div>
      {query.results.map((r) => {
        const open = expanded === r._id;
        const current = r._id === candidate;
        return (
          <div key={r._id}>
            <div className={cn(grid, "py-2 hover:bg-muted/50", open && "bg-muted/50")}>
              <button
                type="button"
                className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
                aria-expanded={open}
                onClick={() => expand(open ? null : r._id)}
              >
                <ChevronRight
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform",
                    open && "rotate-90",
                  )}
                />
                <span className="truncate font-mono font-medium">{r.version}</span>
                {(r.is_active || current) && (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-xs font-medium",
                      current ? "bg-accent text-accent-foreground" : "bg-success/10 text-success",
                    )}
                  >
                    {current ? "Rollout" : "Stable"}
                  </span>
                )}
              </button>
              <span className="hidden truncate text-muted-foreground md:block">{r.file_name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {(r.byte_size / 1048576).toFixed(1)} MB
              </span>
              <span className="hidden text-muted-foreground md:block">
                {new Date(r._creationTime).toLocaleDateString(undefined, { dateStyle: "medium" })}
              </span>
              <ClientRowOptions
                id={r._id}
                version={r.version}
                stable={r.is_active}
                candidate={current}
                locked={locked || !!candidate}
                pilot={!candidate && eligible.has(r._id) ? () => start(r._id) : undefined}
              />
            </div>
            {open && (
              <div className="space-y-2 bg-muted/50 px-5 pb-4 text-sm">
                <p className="break-all md:hidden">
                  {r.file_name} · {new Date(r._creationTime).toLocaleDateString()}
                </p>
                <p className="max-h-44 overflow-auto whitespace-pre-wrap break-words">
                  {r.notes || "No release notes."}
                </p>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  SHA-256 <code className="break-all">{r.hash}</code>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Copy SHA-256"
                    onClick={() =>
                      void navigator.clipboard.writeText(r.hash).then(
                        () => toast.success("Hash copied"),
                        () => toast.error("Copy failed"),
                      )
                    }
                  >
                    <Copy />
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {query.status !== "Exhausted" && (
        <div className="p-2 text-center">
          <Button variant="ghost" disabled={query.isLoading} onClick={() => query.loadMore(50)}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
