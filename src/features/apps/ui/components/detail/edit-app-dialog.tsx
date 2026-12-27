"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FileSlot, appIconUrl } from "../create/upload";
import { useApp, useUpdateApp } from "../../api";
import { toast } from "sonner";
import { useState } from "react";

const formSchema = z.object({
  display_name: z.string().min(2, {
    message: "Name must be at least 2 characters.",
  }),
  description: z.string().optional(),
  publisher: z.string().min(2, {
    message: "Publisher must be at least 2 characters.",
  }),
});

interface EditAppDialogProps {
  appId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditAppDialog({
  appId,
  open,
  onOpenChange,
}: EditAppDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b py-4 pr-12 pl-5 text-left">
          <DialogTitle>Edit app</DialogTitle>
          <DialogDescription className="sr-only">
            Change the app icon, name, publisher and description.
          </DialogDescription>
        </DialogHeader>
        <AppDetails
          key={appId}
          appId={appId}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function AppDetails({
  appId,
  onSaved,
}: {
  appId: string;
  onSaved: () => void;
}) {
  const app = useApp(appId);
  if (!app)
    return (
      <p role="status" className="p-5 text-sm text-muted-foreground">
        {app === undefined ? "Loading app…" : "App not found."}
      </p>
    );
  return <AppDetailsForm app={app} onSaved={onSaved} />;
}

function AppDetailsForm({
  app,
  onSaved,
}: {
  app: NonNullable<ReturnType<typeof useApp>>;
  onSaved: () => void;
}) {
  const updateApp = useUpdateApp();
  const [icon, setIcon] = useState<{ id: string | null; src?: string }>();
  const [uploading, setUploading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      display_name: app.display_name,
      description: app.description || "",
      publisher: app.publisher || "",
    },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (uploading) return;
    try {
      await updateApp({
        id: app.id,
        data: { ...values, iconFileId: icon?.id },
      });
      toast.success("App updated successfully");
      onSaved();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error(`Error updating app: ${message}`);
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex min-h-0 flex-col"
      >
        <fieldset
          disabled={isSubmitting}
          className="min-h-0 min-w-0 space-y-4 overflow-y-auto p-5"
        >
          <FileSlot
            kind="icon"
            label="App icon"
            src={icon ? icon.src : appIconUrl(app.id, app.iconFileId)}
            onChange={(file, src) =>
              setIcon({ id: file?.storageId ?? null, src })
            }
            onBusy={setUploading}
          />
          <FormField
            control={form.control}
            name="display_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input placeholder="App name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="publisher"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Publisher</FormLabel>
                <FormControl>
                  <Input placeholder="Publisher name" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Description</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="App description"
                    className="resize-none min-h-[100px]"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </fieldset>
        <DialogFooter className="shrink-0 flex-row justify-end border-t p-4">
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </DialogClose>
          <Button type="submit" disabled={isSubmitting || uploading}>
            {isSubmitting ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}
