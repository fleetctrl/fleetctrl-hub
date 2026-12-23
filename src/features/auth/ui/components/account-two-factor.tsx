"use client";

import { useState } from "react";
import { Copy, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { authClient } from "../auth-client";

type Action = "enable" | "codes" | "disable";
type Step =
  | { name: "password" }
  | { name: "confirm"; uri: string; backupCodes: string[] }
  | { name: "codes"; backupCodes: string[] };

const texts = {
  enable: {
    title: "Set up two-factor authentication",
    description: "Enter your password to connect an authenticator app.",
    submit: "Continue",
  },
  codes: {
    title: "Create new backup codes",
    description: "Your previous backup codes will stop working.",
    submit: "Create codes",
  },
  disable: {
    title: "Turn off two-factor authentication",
    description: "Your password alone will be enough to sign in. Your backup codes will stop working.",
    submit: "Turn off",
  },
} satisfies Record<Action, { title: string; description: string; submit: string }>;

export function AccountTwoFactor() {
  const enabled = authClient.useSession().data?.user.twoFactorEnabled;
  const [action, setAction] = useState<Action>();

  return (
    <Item variant="outline">
      <ItemContent className="p-4">
        <FieldSet>
          <FieldLegend className="flex items-center gap-2">
            Two-factor authentication
            <Badge variant={enabled ? "secondary" : "outline"}>
              {enabled && <ShieldCheck />} {enabled ? "On" : "Off"}
            </Badge>
          </FieldLegend>
          <FieldDescription>
            Require a code from an authenticator app when you sign in with your password.
          </FieldDescription>
          <div className="flex flex-wrap gap-2">
            {enabled ? (
              <>
                <Button variant="outline" onClick={() => setAction("codes")}>New backup codes</Button>
                <Button variant="outline" onClick={() => setAction("disable")}>Turn off</Button>
              </>
            ) : (
              <Button onClick={() => setAction("enable")}>Set up</Button>
            )}
          </div>
        </FieldSet>
      </ItemContent>
      {action && <TwoFactorDialog action={action} close={() => setAction(undefined)} />}
    </Item>
  );
}

function TwoFactorDialog({ action, close }: { action: Action; close: () => void }) {
  const [step, setStep] = useState<Step>({ name: "password" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function run(data: FormData) {
    const { twoFactor } = authClient;
    if (step.name === "confirm") {
      const result = await twoFactor.verifyTotp({ code: String(data.get("code")).replace(/\s/g, "") });
      if (result.error) return result.error;
      toast.success("Two-factor authentication is on");
      setStep({ name: "codes", backupCodes: step.backupCodes });
      return;
    }
    const password = String(data.get("password"));
    if (action === "enable") {
      const result = await twoFactor.enable({ password });
      if (result.error) return result.error;
      setStep({ name: "confirm", uri: result.data.totpURI, backupCodes: result.data.backupCodes });
    } else if (action === "codes") {
      const result = await twoFactor.generateBackupCodes({ password });
      if (result.error) return result.error;
      setStep({ name: "codes", backupCodes: result.data.backupCodes });
    } else {
      const result = await twoFactor.disable({ password });
      if (result.error) return result.error;
      toast.success("Two-factor authentication is off");
      close();
    }
  }

  async function submit(data: FormData) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const failure = await run(data);
      if (failure) setError(failure.message || "The request failed. Try again.");
    } catch {
      setError("The request failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  const heading =
    step.name === "confirm"
      ? { title: "Scan the QR code", description: "Scan it with your authenticator app, then enter the six-digit code it shows." }
      : step.name === "codes"
        ? {
            title: "Save your backup codes",
            description: "Each code signs you in once if you lose your authenticator. You won’t see them again.",
          }
        : texts[action];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent
        className="sm:max-w-[440px]"
        showCloseButton={!pending}
        // The codes are shown once, so a stray click must not dismiss them.
        onInteractOutside={(event) => {
          if (step.name !== "password") event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>{heading.title}</DialogTitle>
          <DialogDescription>{heading.description}</DialogDescription>
        </DialogHeader>
        {step.name === "codes" ? (
          <>
            <ul className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-4 text-center font-mono text-sm">
              {step.backupCodes.map((code) => <li key={code}>{code}</li>)}
            </ul>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(step.backupCodes.join("\n"));
                    toast.success("Backup codes copied");
                  } catch {
                    setError("Select the codes and copy them manually.");
                  }
                }}
              >
                <Copy /> Copy codes
              </Button>
              <Button onClick={close}>I’ve saved them</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            key={step.name}
            className="grid min-w-0 gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            {step.name === "confirm" ? (
              <>
                {/* Scanners need dark modules on a light background in either theme. */}
                <div className="mx-auto rounded-lg border bg-white p-3">
                  <QRCodeSVG value={step.uri} size={184} title="Authenticator setup QR code" />
                </div>
                <div className="grid gap-1 text-sm">
                  <span className="text-muted-foreground">Can’t scan it? Enter this key in the app:</span>
                  <code className="break-all select-all">{new URL(step.uri).searchParams.get("secret")}</code>
                </div>
                <Label className="grid gap-2">
                  Authentication code
                  <Input
                    name="code"
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={16}
                    placeholder="123456"
                    className="font-mono tracking-widest"
                  />
                </Label>
              </>
            ) : (
              <Label className="grid gap-2">
                Password
                <Input name="password" type="password" required autoFocus autoComplete="current-password" maxLength={128} />
              </Label>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={close}>Cancel</Button>
              <Button type="submit" variant={action === "disable" ? "destructive" : "default"} disabled={pending}>
                {pending && <Spinner />}
                {step.name === "confirm" ? "Turn on" : texts[action].submit}
              </Button>
            </DialogFooter>
          </form>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
