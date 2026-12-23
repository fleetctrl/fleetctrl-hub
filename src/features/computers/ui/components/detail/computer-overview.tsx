"use client";

import { Copy, Cpu, Monitor, Network } from "lucide-react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import type { ComputerDetail } from "../../api";

export function ComputerOverview({
  computer,
  lastConnection,
}: {
  computer: ComputerDetail;
  lastConnection?: number;
}) {
  const hardware = computer.hardware;
  return (
    <div className="grid gap-6 @min-[650px]:grid-cols-2 @min-[650px]:gap-x-10">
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
          {computer.mac && (
            <DetailRow label="MAC address">
              <CopyValue value={computer.mac} label="MAC address" />
            </DetailRow>
          )}
          <DetailRow label="Last check-in">
            {lastConnection ? new Date(lastConnection).toLocaleString() : "—"}
          </DetailRow>
          <DetailRow label="Enrolled">{new Date(computer.createdAt).toLocaleDateString()}</DetailRow>
          {computer.rustdeskId !== undefined && (
            <DetailRow label="RustDesk ID">
              <CopyValue value={String(computer.rustdeskId)} label="RustDesk ID" />
            </DetailRow>
          )}
          {computer.intuneId && (
            <DetailRow label="Intune ID">
              <CopyValue value={computer.intuneId} label="Intune ID" />
            </DetailRow>
          )}
        </dl>
      </section>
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
