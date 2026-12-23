"use client";

import { Cpu, Monitor, Network } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { ComputerDetail } from "../../api";
import { CopyValue, DetailRow, formatBytes, SectionTitle } from "./detail-list";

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
