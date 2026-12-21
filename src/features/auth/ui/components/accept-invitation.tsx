"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { acceptInvitation, previewInvitation } from "../api";

export function AcceptInvitation() {
  const [invitation, setInvitation] = useState<
    Awaited<ReturnType<typeof previewInvitation>> & { token: string }
  >();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    const token = window.location.hash.slice(1);
    if (!token) {
      setError("Open the full invitation link sent by your administrator.");
      return;
    }
    previewInvitation(token)
      .then((data) => {
        if (active) setInvitation({ ...data, token });
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);

  if (done || (!invitation && error)) {
    return (
      <div className="grid gap-4">
        <h1 className="text-xl font-semibold">{done ? "Your account is ready" : "Invitation unavailable"}</h1>
        <p className="break-all text-sm text-muted-foreground">
          {done ? `Sign in with ${invitation?.email} and your new password.` : error}
        </p>
        <Button asChild>
          <Link href="/sign-in" replace>
            Sign in
          </Link>
        </Button>
      </div>
    );
  }
  if (!invitation) return <Spinner aria-label="Checking invitation" />;
  return (
    <form
      className="grid w-full min-w-0 gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        const password = String(data.get("password"));
        if (password !== data.get("confirm")) return setError("Passwords do not match.");
        setPending(true);
        setError("");
        try {
          await acceptInvitation({ token: invitation.token, name: String(data.get("name")), password });
          window.history.replaceState(null, "", window.location.pathname);
          setDone(true);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Unable to accept this invitation.");
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="grid gap-2">
        <h1 className="text-[22px] font-semibold tracking-tight">Join FleetCtrl</h1>
        <p className="break-words text-sm text-muted-foreground">
          Create your {invitation.role === "administrator" ? "administrator" : "user"} account for{" "}
          <strong className="break-all text-foreground">{invitation.email}</strong>.
        </p>
      </div>
      <Label className="grid gap-2">
        Full name
        <Input name="name" autoComplete="name" maxLength={128} required />
      </Label>
      <Label className="grid gap-2">
        Password
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          required
          minLength={8}
          maxLength={128}
        />
      </Label>
      <Label className="grid gap-2">
        Confirm password
        <Input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
        />
      </Label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button disabled={pending}>{pending ? "Creating account…" : "Accept invitation"}</Button>
    </form>
  );
}
