"use client";

import { AppWindow, HardDrive, Laptop, MemoryStick, Network, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Progress } from "@/components/ui/progress";
import type { ComputerDetails } from "../../api";
import { CopyValue, DetailRow, formatBytes, SectionTitle } from "./detail-list";
import { DetailsState } from "./details-state";

export function ComputerInventory({ computerId }: { computerId: string }) {
  return <DetailsState computerId={computerId}>{(details) => <Inventory details={details} />}</DetailsState>;
}

function Inventory({ details }: { details: ComputerDetails }) {
  const { device, windows, security, memoryModules, graphics, disks, volumes, adapters } = details;
  return (
    <div className="grid gap-6 @min-[650px]:grid-cols-2 @min-[650px]:gap-x-10">
      {device && (
        <Section icon={<Laptop />} title="Device">
          <DetailRow label="Manufacturer">{device.manufacturer ?? "—"}</DetailRow>
          <DetailRow label="Model">{device.model ?? "—"}</DetailRow>
          <DetailRow label="Serial number">
            <CopyValue value={device.serial_number} label="Serial number" />
          </DetailRow>
          {device.chassis && (
            <DetailRow label="Type">
              <span className="capitalize">{device.chassis}</span>
            </DetailRow>
          )}
          <DetailRow label="BIOS">{joined(device.bios_version, device.bios_date && formatDay(device.bios_date))}</DetailRow>
        </Section>
      )}
      {windows && (
        <Section icon={<AppWindow />} title="Windows">
          <DetailRow label="Version">{joined(windows.display_version, windows.build && `build ${windows.build}`)}</DetailRow>
          <DetailRow label="Installed">{formatTime(windows.installed_at)}</DetailRow>
          <DetailRow label="Last start">{formatTime(windows.last_boot_at)}</DetailRow>
          <DetailRow label="Restart needed">{windows.reboot_pending ? "Yes, to finish updates" : "No"}</DetailRow>
          <DetailRow label="Domain">{windows.domain ?? "Not joined"}</DetailRow>
        </Section>
      )}
      {(memoryModules || graphics) && (
        <Section icon={<MemoryStick />} title="Memory and graphics">
          {memoryModules?.map((module, index) => (
            <DetailRow key={index} label={module.slot ?? `Module ${index + 1}`}>
              {joined(
                formatBytes(module.size_bytes),
                module.type,
                module.speed_mts ? `${module.speed_mts} MT/s` : undefined,
              )}
              <Note>{joined(module.manufacturer, module.part_number)}</Note>
            </DetailRow>
          ))}
          {graphics?.map((adapter, index) => (
            <DetailRow key={index} label="Graphics">
              {adapter.name}
              <Note>
                {joined(
                  adapter.memory_bytes ? formatBytes(adapter.memory_bytes) : undefined,
                  adapter.driver_version && `driver ${adapter.driver_version}`,
                )}
              </Note>
            </DetailRow>
          ))}
        </Section>
      )}
      {security && (
        <Section icon={<ShieldCheck />} title="Security">
          <DetailRow label="Secure Boot">{onOff(security.secure_boot, "Not supported")}</DetailRow>
          <DetailRow label="TPM">{security.tpm_version ?? "Not found"}</DetailRow>
          {volumes?.map((volume) => (
            <DetailRow key={volume.drive} label={`BitLocker ${volume.drive}`}>
              {onOff(volume.bitlocker, "Unknown")}
            </DetailRow>
          ))}
        </Section>
      )}
      {(disks || volumes) && (
        <Section icon={<HardDrive />} title="Storage" wide>
          {disks?.map((disk, index) => (
            <DetailRow key={index} label={`Disk ${index + 1}`}>
              {disk.name}
              <Note>{joined(formatBytes(disk.size_bytes), disk.bus_type, disk.media_type)}</Note>
              {disk.health && disk.health !== "healthy" && (
                <span className="block text-xs text-destructive">Windows reports the disk as {disk.health}</span>
              )}
            </DetailRow>
          ))}
          {volumes?.map((volume) => (
            <DetailRow key={volume.drive} label={joined(volume.drive, volume.label)}>
              {formatBytes(volume.free_bytes)} free of {formatBytes(volume.total_bytes)}
              {volume.file_system && ` · ${volume.file_system}`}
              {volume.total_bytes > 0 && (
                <Progress
                  aria-label={`Disk space used on ${volume.drive}`}
                  className="mt-2 h-1.5 max-w-xs border-0"
                  value={100 * (1 - volume.free_bytes / volume.total_bytes)}
                />
              )}
            </DetailRow>
          ))}
        </Section>
      )}
      {adapters && (
        <Section icon={<Network />} title="Network adapters" wide>
          {/* Connected adapters first, otherwise in the order of Windows. */}
          {adapters
            .toSorted((a, b) => Number(b.connected) - Number(a.connected))
            .map((adapter, index) => (
              <DetailRow key={index} label={adapter.name}>
                {adapter.connected ? joined("Connected", formatSpeed(adapter.speed_bps)) : "Disconnected"}
                <Note>{joined(adapter.description, adapter.physical ? undefined : "virtual")}</Note>
                {adapter.mac && <AddressLine label="MAC" values={[adapter.mac]} />}
                <AddressLine label={adapter.dhcp ? "IP (DHCP)" : "IP"} values={adapter.addresses} />
                <AddressLine label="Gateway" values={adapter.gateways} />
                <AddressLine label="DNS" values={adapter.dns_servers} />
              </DetailRow>
            ))}
        </Section>
      )}
      <p className="text-xs text-muted-foreground @min-[650px]:col-span-2">
        Last inventory {new Date(details.updatedAt).toLocaleString()}
      </p>
    </div>
  );
}

function Section({ icon, title, wide, children }: {
  icon: ReactNode;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={wide ? "@min-[650px]:col-span-2" : undefined}>
      <SectionTitle>
        {icon}
        {title}
      </SectionTitle>
      <dl>{children}</dl>
    </section>
  );
}

function Note({ children }: { children: string }) {
  return children === "—" ? null : <span className="block text-xs text-muted-foreground">{children}</span>;
}

function AddressLine({ label, values }: { label: string; values?: string[] }) {
  if (!values?.length) return null;
  return (
    <span className="block text-xs">
      <span className="text-muted-foreground">{label}</span> <span className="font-mono">{values.join(", ")}</span>
    </span>
  );
}

function joined(...values: (string | undefined)[]) {
  return values.filter(Boolean).join(" · ") || "—";
}

function onOff(value: boolean | undefined, missing: string) {
  return value === undefined ? missing : value ? "On" : "Off";
}

function formatTime(value?: number) {
  return value ? new Date(value).toLocaleString() : "—";
}

/** Formats `YYYY-MM-DD` without shifting it to another day in the local time zone. */
export function formatDay(value: string) {
  return new Date(value).toLocaleDateString(undefined, { timeZone: "UTC" });
}

function formatSpeed(bps?: number) {
  if (!bps) return undefined;
  const [value, unit] = bps >= 1e9 ? [bps / 1e9, "Gbit/s"] : [bps / 1e6, "Mbit/s"];
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`;
}
