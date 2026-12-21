import type { ColumnDef, Table } from "@tanstack/react-table";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, CircleArrowUp, ExternalLink } from "lucide-react";
import { cn, relativeTime } from "@/lib/utils";
import type { ComputerListItem } from "../../api";
import RowOptions from "./computers-row-options";

export type FleetRow = {
  computer: ComputerListItem;
  online: boolean;
  seen: number;
  update: boolean;
};

export type FleetSort = "Name" | "OS" | "Last seen";

export type FleetControls = {
  sort: FleetSort;
  descending: boolean;
  onSort: (by: FleetSort) => void;
  select: (id: string) => void;
  onDeleted: (id: string) => void;
};

function controls(table: Table<FleetRow>) {
  return table.options.meta as FleetControls;
}

function header(label: FleetSort, table: Table<FleetRow>) {
  const { sort, descending, onSort } = controls(table);
  const Icon = sort !== label ? ArrowUpDown : descending ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      className="flex h-9 cursor-pointer items-center gap-1.5 hover:text-foreground"
      onClick={() => onSort(label)}
      aria-label={`Sort by ${label}`}
    >
      {label}
      <Icon size={13} className={sort === label ? "text-primary" : ""} />
    </button>
  );
}

export const computersColumns: ColumnDef<FleetRow>[] = [
  {
    id: "name",
    size: 202,
    header: ({ table }) => header("Name", table),
    cell: ({ row, table }) => {
      const { select } = controls(table);
      const { id, name } = row.original.computer;
      return (
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="cursor-pointer truncate font-medium hover:text-primary"
            aria-pressed={row.getIsSelected()}
            onClick={() => select(id)}
          >
            {name || "Unnamed computer"}
          </button>
          <Link
            href={`/computers/${encodeURIComponent(id)}`}
            aria-label={`Open ${name} in full page`}
            title="Open page"
            className="shrink-0 text-muted-foreground hover:text-primary"
          >
            <ExternalLink size={13} />
          </Link>
        </div>
      );
    },
  },
  {
    id: "online",
    header: "Status",
    size: 90,
    cell: ({ row }) => (
      <span className="flex items-center gap-2">
        <span className={cn("size-2 rounded-full", row.original.online ? "bg-emerald-500" : "bg-zinc-400")} />
        {row.original.online ? "Online" : "Offline"}
      </span>
    ),
  },
  {
    id: "loginUser",
    header: "User",
    size: 137,
    accessorFn: (row) => row.computer.loginUser || "—",
  },
  {
    id: "os",
    header: ({ table }) => header("OS", table),
    size: 192,
    accessorFn: (row) => [row.computer.os, row.computer.osVersion].filter(Boolean).join(" ") || "—",
  },
  {
    id: "client",
    header: "Client",
    size: 96,
    cell: ({ row }) => (
      <span className="flex items-center gap-1.5 font-mono text-xs">
        {row.original.computer.clientVersion ?? "—"}
        {row.original.update && (
          <CircleArrowUp className="size-3.5 text-warning" aria-label="Update needed" />
        )}
      </span>
    ),
  },
  {
    id: "seen",
    header: ({ table }) => header("Last seen", table),
    size: 112,
    cell: ({ row }) =>
      row.original.seen ? (
        <span title={new Date(row.original.seen).toLocaleString()}>{relativeTime(row.original.seen)}</span>
      ) : (
        "Never"
      ),
  },
  {
    id: "ip",
    header: "IP address",
    size: 136,
    accessorFn: (row) => row.computer.ip || "—",
  },
  {
    id: "rustdesk",
    header: "RustDesk ID",
    size: 118,
    accessorFn: (row) => row.computer.rustdeskId ?? "—",
  },
  {
    id: "actions",
    size: 52,
    cell: ({ row, table }) => (
      <RowOptions
        rustdeskId={row.original.computer.rustdeskId}
        computerId={row.id}
        name={row.original.computer.name}
        onDeleted={controls(table).onDeleted}
      />
    ),
  },
];
