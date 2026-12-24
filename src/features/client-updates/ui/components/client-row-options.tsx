"use client";
import { useState } from "react";
import { MoreHorizontal, Pause, Play, Trash2, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useActivateClientUpdate, useDeactivateClientUpdate, useRemoveClientUpdate } from "../api";
import { Confirmation, type Decision } from "./confirmation";

export default function ClientRowOptions({
  id,
  version,
  stable,
  candidate,
  locked,
  pilot,
}: {
  id: string;
  version: string;
  stable: boolean;
  candidate: boolean;
  locked: boolean;
  pilot?: () => void;
}) {
  const activate = useActivateClientUpdate(),
    deactivate = useDeactivateClientUpdate(),
    remove = useRemoveClientUpdate();
  const [decision, confirm] = useState<Decision | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={"Actions for " + version}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {pilot && (
            <DropdownMenuItem onSelect={pilot}>
              <FlaskConical />
              Start pilot
            </DropdownMenuItem>
          )}
          {stable ? (
            <DropdownMenuItem
              disabled={locked}
              onSelect={() =>
                confirm({
                  title: "Deactivate " + version + "?",
                  description:
                    "Computers will stop receiving stable updates. Enrollment will no longer offer this installer.",
                  label: "Deactivate",
                  apply: () => deactivate({ id }),
                  success: "Stable version deactivated",
                })
              }
            >
              <Pause />
              Deactivate
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={locked}
              onSelect={() =>
                confirm({
                  title: "Make " + version + " stable for all?",
                  description:
                    "All eligible computers will receive this version immediately, bypassing pilot testing. Newer clients will keep their version.",
                  label: "Set as stable",
                  apply: () => activate({ id }),
                  success: "Stable version updated",
                })
              }
            >
              <Play />
              Set as stable for all
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            disabled={stable || candidate}
            className="text-destructive"
            onSelect={() =>
              confirm({
                title: "Delete " + version + "?",
                description: "This permanently removes the release from the library.",
                label: "Delete release",
                danger: true,
                apply: () => remove({ id }),
                success: "Release removed",
              })
            }
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirmation decision={decision} close={() => confirm(null)} />
    </>
  );
}
