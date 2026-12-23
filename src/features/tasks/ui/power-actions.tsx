"use client";

import { Power, RotateCw, Zap } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/call";
import { POWER_TASKS } from "../contract";
import { usePowerTask, useWakeRequest, type PowerAction } from "./api";

const actions = {
  RESTART: { label: "Restart", Icon: RotateCw },
  SHUTDOWN: { label: "Shut down", Icon: Power },
};

type Props = { computerId: string; name: string; isOnline: boolean };

export function PowerActions({ computerId, name, isOnline }: Props) {
  const { task, isError, busy, sending, submit } = usePowerTask(computerId);
  const wake = useWakeRequest(computerId);
  const disabled = !isOnline || busy || isError;
  const showWake = !!wake.request && (!task || wake.request.createdAt > task.createdAt);

  async function request(action: PowerAction) {
    try {
      await submit(action);
      toast.success("cancelId" in action ? "Request cancelled" : `${actions[action.taskType].label} request queued for ${name || computerId}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Couldn’t confirm the request. Check its status before trying again.");
    }
  }

  async function requestWake() {
    try {
      await wake.submit();
      toast.success(`Waking ${name || computerId}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Couldn’t confirm the request. Check its status before trying again.");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5 @lg:ml-auto @lg:items-end">
      <div className="flex gap-2">
        {!isOnline && (
          <Button variant="outline" size="sm" disabled={wake.busy || wake.isError} onClick={() => void requestWake()}>
            <Zap /> Wake
          </Button>
        )}
        {isOnline && POWER_TASKS.map((type) => {
          const { label, Icon } = actions[type];
          return (
            <AlertDialog key={type}>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" disabled={disabled}>
                  <Icon /> {label}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle className="break-all">{label} {name || computerId}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will interrupt anyone using the PC. Unsaved work may be lost.
                    The request expires if the PC doesn’t pick it up within five minutes.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-white hover:bg-destructive/90"
                    disabled={disabled}
                    onClick={() => void request({ taskType: type })}
                  >
                    {label}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          );
        })}
      </div>
      <div role="status" className="text-xs text-muted-foreground empty:hidden @lg:text-right">
        {isError || wake.isError ? "Power status unavailable" : showWake && wake.request ? (
          <span className="[overflow-wrap:anywhere]">
            Wake · {new Date(wake.request.createdAt).toLocaleString()} ·{" "}
            {{
              PENDING: wake.request.packetSent ? "Packet sent, waiting for PC to start" : "Waiting for a PC on the same network",
              SUCCESS: "PC came online",
              ERROR: <span className="text-destructive">{wake.request.error}</span>,
            }[wake.request.status]}
          </span>
        ) : task && (
          <span className="[overflow-wrap:anywhere]">
            {task.taskType === "RESTART" ? "Restart" : "Shutdown"} · {new Date(task.createdAt).toLocaleString()} ·{" "}
            {{
              PENDING: (
                <>
                  Waiting for PC{" "}
                  <button
                    className="cursor-pointer font-medium text-primary hover:underline disabled:opacity-50"
                    disabled={sending}
                    onClick={() => void request({ cancelId: task.id })}
                  >
                    Cancel
                  </button>
                </>
              ),
              CANCELLED: "Cancelled",
              IN_PROGRESS: "Picked up by PC",
              SUCCESS: "Accepted by Windows",
              ERROR: <span className="text-destructive">{task.error || "Request failed"}</span>,
            }[task.status]}
          </span>
        )}
      </div>
    </div>
  );
}
