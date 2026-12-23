"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";

export function CopyValue({ value, label }: { value?: string; label: string }) {
  if (!value) return "—";
  return (
    <button
      className="flex max-w-full cursor-pointer items-center gap-2 break-all text-left font-mono text-xs hover:text-primary"
      aria-label={`Copy ${label} ${value}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success(`${label} copied`);
        } catch {
          toast.error("Clipboard unavailable");
        }
      }}
    >
      {value}
      <Copy className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function formatBytes(bytes: number) {
  return `${(bytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 1 })} GiB`;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {children}
    </h2>
  );
}

export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[min(40%,9rem)_minmax(0,1fr)] items-baseline gap-3 border-b border-border/70 py-2 text-[13px] last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
