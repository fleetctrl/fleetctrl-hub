"use client";

import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { VirtualTable } from "@/components/virtual-table";
import { computersColumns, type FleetRow, type FleetControls } from "./computers-columns";

type Props = FleetControls & { rows: FleetRow[]; selected?: string };

export function ComputersTable({ rows, selected, ...controls }: Props) {
  const table = useReactTable({
    data: rows,
    columns: computersColumns,
    meta: controls,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.computer.id,
    state: { rowSelection: selected ? { [selected]: true } : {} },
  });

  return (
    <VirtualTable
      table={table}
      ariaLabel="Fleet computers"
      pinnedStartColumns={1}
      pinnedEndColumns={1}
      selectedIndex={rows.findIndex((row) => row.computer.id === selected)}
      onRowSelect={controls.select}
      height="100%"
      className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] rounded-none border-x-0 border-b-0 shadow-none [&_table]:text-[13px] [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_tbody_tr]:cursor-pointer [&_tr[data-state=selected]>td]:bg-accent [&_tr[data-state=selected]>td:first-child]:text-accent-foreground"
      emptyMessage="No matching computers"
      isInitialLoading={false}
      isLoadingMore={false}
      hasMore={false}
      onLoadMore={() => {}}
    />
  );
}
