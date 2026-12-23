"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "../auth-client";

/** Second step of a password sign-in. Better Auth keeps the pending sign-in in a ten-minute cookie. */
export function TwoFactorForm({ onVerified, onCancel }: { onVerified: () => void; onCancel: (message?: string) => void }) {
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(data: FormData) {
    if (pending) return;
    setPending(true);
    setError("");
    const code = String(data.get("code")).replace(/\s/g, "");
    try {
      const result = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code })
        : await authClient.twoFactor.verifyTotp({ code });
      if (!result.error) {
        onVerified();
        return;
      }
      if (result.error.code === "INVALID_TWO_FACTOR_COOKIE") {
        onCancel("Your sign-in expired. Enter your password again.");
        return;
      }
      setError(
        result.error.status === 401
          ? "This code is not valid. Check it and try again."
          : result.error.message || "Unable to verify the code. Please try again.",
      );
    } catch {
      setError("Unable to verify the code. Please try again.");
    }
    setPending(false);
  }

  return (
    <form
      className="grid w-full min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(new FormData(event.currentTarget));
      }}
    >
      <div className="grid gap-2">
        <h1 className="text-[22px] font-semibold tracking-tight">Two-factor authentication</h1>
        <p className="text-sm text-muted-foreground">
          {useBackupCode
            ? "Enter one of the backup codes you saved. Each code works once."
            : "Enter the six-digit code from your authenticator app."}
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="code">{useBackupCode ? "Backup code" : "Authentication code"}</Label>
        <Input
          key={useBackupCode ? "backup" : "totp"}
          id="code"
          name="code"
          required
          autoFocus
          spellCheck={false}
          autoCapitalize="none"
          autoComplete={useBackupCode ? "off" : "one-time-code"}
          inputMode={useBackupCode ? "text" : "numeric"}
          maxLength={16}
          placeholder={useBackupCode ? "xxxxx-xxxxx" : "123456"}
          className="h-10 font-mono tracking-widest"
          disabled={pending}
        />
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      </div>
      <Button type="submit" className="h-10 w-full rounded-md font-semibold" disabled={pending}>
        {pending && <Spinner />} Verify
      </Button>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="link" className="h-auto p-0" disabled={pending} onClick={() => onCancel()}>
          Back to sign in
        </Button>
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          disabled={pending}
          onClick={() => {
            setUseBackupCode(!useBackupCode);
            setError("");
          }}
        >
          {useBackupCode ? "Use authenticator app" : "Use a backup code"}
        </Button>
      </div>
    </form>
  );
}
