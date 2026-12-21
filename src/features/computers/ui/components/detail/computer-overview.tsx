"use client";

import { Copy, Cpu, Monitor, Network } from "lucide-react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, relativeTime } from "@/lib/utils";
import type { ComputerDetail } from "../../api";
import { useComputerStatus } from "../../presence";

export function ComputerOverview({
  computer,
  children,
}: {
  computer: ComputerDetail | null | undefined;
  children: React.ReactNode;
}) {
  if (computer === undefined) {
    return (
      <div className="flex w-full flex-col gap-6 py-6">
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (!computer) {
    return <div className="py-6 text-sm text-muted-foreground">Computer not found.</div>;
  }
  return <Inspector computer={computer}>{children}</Inspector>;
}

function Inspector({ computer, children }: { computer: ComputerDetail; children: React.ReactNode }) {
  const { isOnline, lastConnection } = useComputerStatus(computer.id, computer.lastConnection);
  const hardware = computer.hardware;

  return (
    <div className="@container w-full min-w-0">
      <div className="flex items-center gap-4 py-5">
        <div aria-hidden className="relative hidden w-[72px] shrink-0 @sm:block">
          <div className="aspect-[1.55] rounded-[5px] border-[3px] border-[#28282f] bg-[url(/ribbons.svg)] bg-cover shadow-sm" />
          <div className="mx-auto h-2 w-3 bg-gradient-to-b from-zinc-500 to-zinc-300" />
          <div className="mx-auto h-0.5 w-8 rounded-full bg-zinc-400" />
        </div>
        <div className="min-w-0">
          <h1 className="break-all text-xl font-semibold tracking-tight">
            {computer.name || "Unnamed computer"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
            <span className={cn("size-2 rounded-full", isOnline ? "bg-emerald-500" : "bg-zinc-400")} />
            <span className="font-medium text-foreground">{isOnline ? "Online" : "Offline"}</span>
            <span>·</span>
            <span title={lastConnection ? new Date(lastConnection).toLocaleString() : undefined}>
              {lastConnection ? "Last seen " + relativeTime(lastConnection) : "Never seen"}
            </span>
          </div>
        </div>
      </div>
      <div className="grid gap-6 border-t py-5 @min-[650px]:grid-cols-2 @min-[650px]:gap-x-10">
        <section>
          <SectionTitle>
            <Monitor />
            System
          </SectionTitle>
          <dl>
            <DetailRow label="User">{computer.loginUser || "—"}</DetailRow>
            <DetailRow label="Operating system">
              {computer.os ?? "—"} {computer.osVersion}
            </DetailRow>
            <DetailRow label="Client version">{computer.clientVersion ?? "—"}</DetailRow>
          </dl>
        </section>
        <section>
          <SectionTitle>
            <Network />
            Management
          </SectionTitle>
          <dl>
            <DetailRow label="IP address">
              <CopyValue value={computer.ip} label="IP address" />
            </DetailRow>
            <DetailRow label="Last check-in">
              {lastConnection ? new Date(lastConnection).toLocaleString() : "—"}
            </DetailRow>
            <DetailRow label="Enrolled">{new Date(computer.createdAt).toLocaleDateString()}</DetailRow>
            {computer.intuneId && (
              <DetailRow label="Intune ID">
                <CopyValue value={computer.intuneId} label="Intune ID" />
              </DetailRow>
            )}
          </dl>
        </section>
        {children}
        <section className="@min-[650px]:col-span-2">
          <SectionTitle>
            <Cpu />
            Hardware
          </SectionTitle>
          {hardware ? (
            <dl>
              <DetailRow label="Processor">{hardware.cpu_name}</DetailRow>
              <DetailRow label="CPU topology">
                {hardware.cpu_cores} cores · {hardware.cpu_logical_processors} logical processors
              </DetailRow>
              <DetailRow label="Memory">{formatBytes(hardware.ram_bytes)}</DetailRow>
              <DetailRow label={`Windows drive ${hardware.system_drive}`}>
                {formatBytes(hardware.system_drive_free_bytes)} free of{" "}
                {formatBytes(hardware.system_drive_total_bytes)}
                <Progress
                  aria-label="Disk space used"
                  className="mt-2 h-1.5 max-w-xs border-0"
                  value={100 * (1 - hardware.system_drive_free_bytes / hardware.system_drive_total_bytes)}
                />
              </DetailRow>
              <DetailRow label="Last inventory">
                {computer.lastInventoryAt ? new Date(computer.lastInventoryAt).toLocaleString() : "—"}
              </DetailRow>
            </dl>
          ) : (
            <p className="py-2 text-[13px] text-muted-foreground">
              This computer hasn’t reported its hardware yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function CopyValue({ value, label }: { value?: string; label: string }) {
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

function formatBytes(bytes: number) {
  return `${(bytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 1 })} GiB`;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {children}
    </h2>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[min(40%,9rem)_minmax(0,1fr)] items-baseline gap-3 border-b border-border/70 py-2 text-[13px] last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
