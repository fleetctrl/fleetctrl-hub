"use client";

import { useEffect, useState } from "react";
import { KeyRound, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemContent } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { authClient, passkeyErrorMessage, supportsPasskeys } from "../auth-client";

type Action = { kind: "add" } | { kind: "remove"; id: string; name: string };

export function AccountPasskeys() {
  const { data: passkeys, isPending, error, refetch } = authClient.useListPasskeys();
  const [supported, setSupported] = useState(true);
  const [action, setAction] = useState<Action>();
  useEffect(() => setSupported(supportsPasskeys()), []);

  return (
    <Item variant="outline">
      <ItemContent className="p-4">
        <FieldSet>
          <FieldLegend>Passkeys</FieldLegend>
          <FieldDescription>
            Sign in with your fingerprint, face, device PIN or security key instead of a password and code.
          </FieldDescription>
          {isPending && <Spinner aria-label="Loading passkeys" />}
          {error && (
            <div role="alert" className="text-sm">
              Unable to load your passkeys.{" "}
              <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button>
            </div>
          )}
          {passkeys && passkeys.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {passkeys.map(({ id, name, createdAt }) => {
                const label = name || "Passkey";
                return (
                  <li key={id} className="flex items-center gap-3 p-3 text-sm">
                    <KeyRound aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{label}</div>
                      {createdAt && (
                        <div className="text-xs text-muted-foreground">
                          Added {new Date(createdAt).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove ${label}`}
                      onClick={() => setAction({ kind: "remove", id, name: label })}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {supported ? (
            <div>
              <Button variant="outline" onClick={() => setAction({ kind: "add" })}>Add passkey</Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              To add a passkey, open the Hub over HTTPS in a browser that supports passkeys.
            </p>
          )}
        </FieldSet>
      </ItemContent>
      {action && <PasskeyDialog action={action} close={() => setAction(undefined)} />}
    </Item>
  );
}

function PasskeyDialog({ action, close }: { action: Action; close: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const adding = action.kind === "add";

  async function add(name: string) {
    // Passing the name here would also replace the account email shown by password managers.
    const created = await authClient.passkey.addPasskey();
    if (created.error) {
      if ("code" in created.error && created.error.code === "SESSION_NOT_FRESH") {
        return "For your security, sign out and sign in again before adding a passkey.";
      }
      return passkeyErrorMessage(created.error) || "Unable to add the passkey. Try again.";
    }
    toast.success("Passkey added");
    if (created.data) {
      const renamed = await authClient.passkey.updatePasskey({ id: created.data.id, name });
      if (renamed.error) toast.error("The passkey works, but its name could not be saved.");
    }
  }

  async function remove(id: string) {
    const result = await authClient.passkey.deletePasskey({ id });
    if (result.error) return result.error.message || "Unable to remove the passkey. Try again.";
    toast.success("Passkey removed");
  }

  async function submit(data: FormData) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const failure = await (action.kind === "add" ? add(String(data.get("name")).trim()) : remove(action.id));
      if (failure) setError(failure);
      else close();
    } catch {
      setError("The request failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{adding ? "Add passkey" : "Remove passkey"}</DialogTitle>
          <DialogDescription>
            {adding
              ? "Name it so you can recognize it later. Your browser will then guide you."
              : "You can no longer sign in with this passkey. Delete it from your device or password manager too."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(new FormData(event.currentTarget));
          }}
        >
          {adding ? (
            <Label className="grid gap-2">
              Name
              <Input
                name="name"
                required
                pattern=".*\S.*"
                autoFocus
                autoComplete="off"
                maxLength={64}
                placeholder="Work laptop"
                disabled={pending}
              />
            </Label>
          ) : (
            <p className="text-sm font-medium break-all">{action.name}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={close}>Cancel</Button>
            <Button type="submit" variant={adding ? "default" : "destructive"} disabled={pending}>
              {pending && <Spinner />} {adding ? "Continue" : "Remove"}
            </Button>
          </DialogFooter>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
