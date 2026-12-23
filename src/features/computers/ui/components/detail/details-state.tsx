"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useComputerDetails, type ComputerDetails } from "../../api";

/** Loads the extended inventory and covers its loading, failed and missing states. */
export function DetailsState({
  computerId,
  children,
}: {
  computerId: string;
  children: (details: ComputerDetails) => ReactNode;
}) {
  const { data, isError, refetch } = useComputerDetails(computerId);
  if (data) return children(data);
  if (isError) {
    return (
      <div role="status" className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
        Couldn’t load the inventory.
        <button type="button" className="cursor-pointer text-primary" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    );
  }
  if (data === undefined) return <Skeleton aria-label="Loading inventory" className="h-28" />;
  return (
    <p className="text-[13px] text-muted-foreground">
      This computer hasn’t reported a detailed inventory yet. It needs an up-to-date client.
    </p>
  );
}
