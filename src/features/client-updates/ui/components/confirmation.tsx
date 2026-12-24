"use client";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";

export type Decision = {
  title: string;
  description: string;
  label: string;
  success: string;
  danger?: boolean;
  apply: () => Promise<null>;
};

export function Confirmation({ decision, close }: { decision: Decision | null; close: () => void }) {
  const [saving, setSaving] = useState(false);
  if (!decision) return null;
  async function save(item: Decision) {
    setSaving(true);
    try {
      await item.apply();
      toast.success(item.success);
      close();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save changes");
    } finally {
      setSaving(false);
    }
  }
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{decision.title}</AlertDialogTitle>
          <AlertDialogDescription>{decision.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
          <Button
            variant={decision.danger ? "destructive" : "default"}
            disabled={saving}
            onClick={() => void save(decision)}
          >
            {saving ? "Saving…" : decision.label}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
