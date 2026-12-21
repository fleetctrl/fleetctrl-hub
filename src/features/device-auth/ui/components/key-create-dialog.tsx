"use client";

import { useState, type ReactElement } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useCreateEnrollmentToken } from "../api";

export default function KeyCreateDialog({ children }: { children: ReactElement }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) setOpen(value);
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent showCloseButton={!pending} className="sm:max-w-[430px]">
        {open && <NewKey pending={pending} setPending={setPending} close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function NewKey({
  pending,
  setPending,
  close,
}: {
  pending: boolean;
  setPending: (pending: boolean) => void;
  close: () => void;
}) {
  const create = useCreateEnrollmentToken();
  const [token, setToken] = useState("");
  const [unlimited, setUnlimited] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"key" | "command" | null>(null);
  const [defaultExpiry] = useState(() => format(Date.now() + 86400000, "yyyy-MM-dd'T'HH:mm:ss"));

  async function copy(value: "key" | "command") {
    try {
      await navigator.clipboard.writeText(value === "key" ? token : `fleetctrl enroll --key "${token}"`);
      setCopied(value);
      setError("");
    } catch {
      setError("Select the key above and copy it manually.");
    }
  }

  if (token)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Enrollment key created</DialogTitle>
          <DialogDescription>
            Copy the key now. On a client with the Hub URL configured, you can also copy the
            enrollment command. It includes the key and may appear in shell history.
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Enrollment key"
          readOnly
          className="font-mono"
          value={token}
          onFocus={(e) => e.currentTarget.select()}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Done
          </Button>
          <Button variant="outline" onClick={() => copy("command")}>
            {copied === "command" ? <Check /> : <Copy />}
            {copied === "command" ? "Copied" : "Copy command"}
          </Button>
          <Button onClick={() => copy("key")}>
            {copied === "key" ? <Check /> : <Copy />}
            {copied === "key" ? "Copied" : "Copy key"}
          </Button>
        </DialogFooter>
      </>
    );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Create enrollment key</DialogTitle>
        <DialogDescription>
          Allow a Windows computer to join this fleet. The default key works once and expires in 24 hours.
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending) return;
          const data = new FormData(event.currentTarget);
          const name = String(data.get("name")).trim();
          const expiresAt = new Date(String(data.get("expiry"))).getTime();
          if (!name) return setError("Enter a key name.");
          if (!Number.isFinite(expiresAt) || expiresAt <= Date.now())
            return setError("Choose a future expiration date.");
          setError("");
          setPending(true);
          try {
            const result = await create({
              name,
              expiresAt,
              remainingUses: unlimited ? -1 : Number(data.get("uses")),
            });
            setToken(result.token);
          } catch {
            setError("Could not create this key. Try again.");
          } finally {
            setPending(false);
          }
        }}
      >
        <Label className="grid gap-2">
          Key name
          <Input name="name" required placeholder="e.g. Reception PC" autoComplete="off" />
        </Label>
        <div className="flex items-end gap-4">
          <Label className="grid gap-2">
            Allowed uses
            <Input
              className="w-28"
              name="uses"
              type="number"
              defaultValue="1"
              min="1"
              max="2147483647"
              required
              disabled={unlimited}
            />
          </Label>
          <Label className="mb-2 flex items-center gap-2">
            <input
              className="size-4 accent-primary"
              type="checkbox"
              checked={unlimited}
              onChange={(event) => setUnlimited(event.target.checked)}
            />
            Unlimited
          </Label>
        </div>
        <Label className="grid min-w-0 gap-2">
          Expires at (local time)
          <Input type="datetime-local" name="expiry" step="1" required defaultValue={defaultExpiry} />
        </Label>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" disabled={pending} variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            <KeyRound />
            {pending ? "Creating…" : "Create key"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
