"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Monitor, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { verifyEnrollment } from "@/features/auth/ui";
import { ApiError } from "@/lib/api/call";
import type { EnrollmentDecision } from "../../contract";
import { decideEnrollment, reviewEnrollment } from "../api";

type Step =
  | { status: "verify" }
  | { status: "code"; email: string; password: string }
  | { status: "pending"; grant: string; name: string; expiresAt: number }
  | { status: "approved" | "completed" | "denied" }
  | { status: "unavailable"; message: string };

export function EnrollmentApproval({ id }: { id: string }) {
  const passwordInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ status: "verify" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Back/forward navigation can restore an entire page, including its in-memory grant.
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onRestore);
    return () => window.removeEventListener("pageshow", onRestore);
  }, []);

  useEffect(() => {
    if (step.status !== "pending") return;
    const timeout = setTimeout(() => setStep({
      status: "unavailable", message: "This request expired. Start enrollment again on your computer.",
    }), Math.max(0, step.expiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [step]);

  async function submit(action: () => Promise<Step>) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      setStep(await action());
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to process this request.";
      if (e instanceof ApiError && e.status !== 400) {
        setStep({ status: "unavailable", message });
      } else {
        setError(message);
      }
    } finally {
      setPending(false);
    }
  }

  async function verify(credentials: { email: string; password: string; code?: string }): Promise<Step> {
    const verification = await verifyEnrollment(id, credentials);
    if ("twoFactorRequired" in verification) {
      return { status: "code", email: credentials.email, password: credentials.password };
    }
    const { grant } = verification;
    const request = await reviewEnrollment(id, grant);
    return request.status === "pending"
      ? { status: "pending", grant, name: request.name, expiresAt: request.expiresAt }
      : { status: request.status };
  }

  if (step.status === "code") {
    const { email, password } = step;
    return (
      <form
        key="code"
        method="post"
        className="grid w-full min-w-0 gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get("code")).replace(/\s/g, "");
          void submit(() => verify({ email, password, code }));
        }}
      >
        <div className="grid gap-2">
          <h1 className="text-[22px] font-semibold tracking-tight">Two-factor authentication</h1>
          <p className="text-sm text-muted-foreground">
            Enter the six-digit code from your authenticator app to verify your administrator account.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="totp">Authentication code</Label>
          <Input
            id="totp" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={16}
            placeholder="123456" className="h-10 font-mono tracking-widest" disabled={pending}
          />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <Button type="submit" disabled={pending}>{pending && <Spinner />} Verify administrator</Button>
      </form>
    );
  }
  if (step.status === "verify") {
    return (
      <form
        key="verify"
        method="post"
        autoComplete="off"
        className="grid w-full min-w-0 gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const password = passwordInput.current;
          if (!password) return;
          const email = String(new FormData(event.currentTarget).get("email"));
          void submit(async () => {
            const verification = verify({ email, password: password.value });
            password.value = "";
            return verification;
          });
        }}
      >
        <div className="grid gap-2">
          <h1 className="text-[22px] font-semibold tracking-tight">Enroll computer</h1>
          <p className="text-sm text-muted-foreground">
            Verify your administrator account for this request only. This won’t sign you in to the dashboard.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Administrator email</Label>
          <Input id="email" name="email" type="email" required autoComplete="off" disabled={pending} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">Password</Label>
          <Input ref={passwordInput} id="password" type="password" required autoComplete="off" disabled={pending} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={pending}>{pending && <Spinner />} Verify administrator</Button>
      </form>
    );
  }
  if (step.status === "unavailable") {
    return (
      <div role="alert" className="grid gap-4">
        <h1 className="text-xl font-semibold">Unable to approve enrollment</h1>
        <p className="text-sm text-muted-foreground">{step.message}</p>
        <Button variant="outline" onClick={() => location.reload()}>Reload request</Button>
      </div>
    );
  }
  if (step.status !== "pending") {
    const denied = step.status === "denied";
    const Icon = denied ? XCircle : CheckCircle2;
    return (
      <div role="status" className="grid gap-3 text-center">
        <Icon className="mx-auto size-9" />
        <h1 className="text-xl font-semibold">{denied ? "Enrollment denied" : "Enrollment approved"}</h1>
        <p className="text-sm break-words text-muted-foreground">
          {denied ? "This request can no longer be used." : "Return to your computer to check the connection."}
          {" "}You can close this tab.
        </p>
      </div>
    );
  }

  const decide = (decision: EnrollmentDecision) => submit(() => decideEnrollment(id, step.grant, decision));
  return (
    <form
      method="post"
      className="grid w-full min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void decide({ decision: "approve", code: String(new FormData(event.currentTarget).get("code")) });
      }}
    >
      <h1 className="text-[22px] font-semibold tracking-tight">Enroll computer</h1>
      <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3">
        <Monitor className="size-5 shrink-0 text-muted-foreground" />
        <strong className="min-w-0 text-sm break-all">{step.name}</strong>
      </div>
      <p className="text-sm text-muted-foreground">
        Only approve a computer you’re setting up. Enter the code shown on that computer to allow FleetCtrl to manage it.
      </p>
      <div className="grid gap-2">
        <Label htmlFor="code">Computer code</Label>
        <Input
          id="code" name="code" required autoComplete="off" spellCheck={false} maxLength={20}
          placeholder="XXXX-XXXX" className="h-10 font-mono tracking-widest uppercase"
          disabled={pending}
        />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <div className="flex gap-3">
        <Button type="button" variant="outline" disabled={pending}
          onClick={() => void decide({ decision: "deny" })}>Deny</Button>
        <Button type="submit" className="flex-1" disabled={pending}>Approve enrollment</Button>
      </div>
    </form>
  );
}
