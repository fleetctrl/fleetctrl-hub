"use client";

import { PageHeading } from "@/components/page-heading";

import { useMemo, useState } from "react";
import {
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";

import { Button } from "@/components/ui/button";

import {
  appsTableColumns,
  type AppRow,
  type AppsTableMeta,
} from "./apps-table-columns";
import Link from "next/link";
import { EditAppDialog } from "../detail/edit-app-dialog";
import { useAppsPaginated } from "../../api";
import { VirtualTable } from "@/components/virtual-table";

const formatDateTime = (timestamp: number) =>
  new Date(timestamp).toLocaleString("cs-CZ", {
    dateStyle: "medium",
    timeStyle: "short",
  });

const PAGE_SIZE = 10;

export function AppsTable() {
  const query = useAppsPaginated({ initialNumItems: PAGE_SIZE });
  const apps = query.results;
  const [editingId, setEditingId] = useState<string | null>(null);

  const appRows: AppRow[] = useMemo(() => {
    if (!apps) {
      return [];
    }
    return apps.map((app) => ({
      id: app.id,
      displayName: app.displayName,
      iconFileId: app.iconFileId,
      groups: app.groups,
      groupsCount: app.groupsCount,
      installedCount: app.installedCount ?? 0,
      createdAtFormatted: formatDateTime(app.createdAt),
      updatedAtFormatted: formatDateTime(app.updatedAt),
    }));
  }, [apps]);

  const table = useReactTable<AppRow>({
    data: appRows,
    columns: appsTableColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    meta: {
      onEdit: setEditingId,
    } satisfies AppsTableMeta,
  });

  return (
    <div className="flex w-full flex-col gap-4 pb-10">
      <PageHeading title="Apps" description="Create apps and deploy them to groups of computers.">
        <Button asChild>
          <Link href="/apps/create">Create app</Link>
        </Button>
      </PageHeading>

      <VirtualTable
        table={table}
        ariaLabel="Apps"
        emptyMessage="No apps yet. Create an app to start deploying software."
        isInitialLoading={query.status === "LoadingFirstPage"}
        isLoadingMore={query.status === "LoadingMore"}
        hasMore={query.status === "CanLoadMore"}
        onLoadMore={() => query.loadMore(PAGE_SIZE)}
        pinnedStartColumns={1}
        pinnedEndColumns={1}
      />
      {editingId && (
        <EditAppDialog
          appId={editingId}
          open
          onOpenChange={(open) => {
            if (!open) setEditingId(null);
          }}
        />
      )}
    </div>
  );
}
