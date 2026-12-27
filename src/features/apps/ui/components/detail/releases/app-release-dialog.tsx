"use client";

import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { ReleaseRow } from "../../../api";
import { AppCreateForm } from "../../create/app-create-form";

export interface AppReleaseDialogProps {
  appId: string;
  isAutoUpdate?: boolean;
  release?: ReleaseRow | null;
  copyableReleases?: ReleaseRow[];
  isLoadingCopyableReleases?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AppReleaseDialog({
  appId,
  isAutoUpdate,
  release,
  copyableReleases,
  isLoadingCopyableReleases,
  open,
  onOpenChange,
}: AppReleaseDialogProps) {
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
        className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <DialogHeader className="shrink-0 border-b py-4 pr-12 pl-4 text-left sm:pl-6">
          <DialogTitle
            ref={title}
            tabIndex={-1}
            className="flex items-center gap-3 focus:outline-none"
          >
            {release ? "Edit release" : "Create release"}
            {release?.version && (
              <span className="truncate font-mono text-sm font-normal text-muted-foreground">
                {release.version}
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Configure the package, scripts and assignments.
          </DialogDescription>
        </DialogHeader>

        <AppCreateForm
          key={release?.id ?? "new"}
          appId={appId}
          auto={isAutoUpdate}
          release={release}
          copies={copyableReleases}
          loading={isLoadingCopyableReleases}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
