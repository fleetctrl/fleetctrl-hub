"use client";

import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRemoveComputer } from "../../api";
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

type Props = {
  computerId: string;
  name: string;
  onDeleted: (id: string) => void;
};

export function DeleteComputerDialog({ computerId, name, onDeleted }: Props) {
  const deleteComputer = useRemoveComputer();

  async function handleDelete() {
    try {
      await deleteComputer({ id: computerId });
      onDeleted(computerId);
      toast.success("Computer deleted");
    } catch (error) {
      console.error(error);
      toast.error("Unable to delete computer");
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-destructive"
          aria-label={`Delete ${name || "this computer"}`}
          title="Delete computer"
        >
          <Trash2 className="size-4" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name || "this computer"}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the computer and its data from FleetCtrl.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={handleDelete}
          >
            Delete computer
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
