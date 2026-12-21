"use client";

import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { Check, Copy, Download, ExternalLink, KeyRound, Monitor, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useActiveClientUpdate } from "@/features/client-updates/ui";
import { useCreateEnrollmentToken } from "@/features/device-auth/ui";

const tabStyle = "h-11 gap-2 rounded-none border-b-2 border-transparent px-3 sm:px-5 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none";

export function EnrollmentDialog({ children, hubUrl }: { children: ReactElement; hubUrl?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent showCloseButton={!pending} className="gap-0 overflow-hidden p-0 sm:max-w-[640px]">
        {open && <Guide hubUrl={hubUrl ?? window.location.origin} pending={pending} setPending={setPending} />}
      </DialogContent>
    </Dialog>
  );
}

function Guide({ hubUrl, pending, setPending }: {
  hubUrl: string;
  pending: boolean;
  setPending: (pending: boolean) => void;
}) {
  const create = useCreateEnrollmentToken();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const command = `fleetctrl enroll --url "${hubUrl}" --key "`;
  async function generate() {
    if (pending || token) return;
    setError("");
    setPending(true);
    try {
      const result = await create({ name: "CLI enrollment", remainingUses: 1, expiresAt: Date.now() + 86_400_000 });
      setToken(result.token);
    } catch {
      setError("Could not generate an enrollment key. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Tabs defaultValue="desktop" className="flex max-h-[calc(90dvh-2px)] min-w-0 flex-col">
      <DialogHeader className="gap-1.5 px-9 pt-6 pb-4 sm:text-center">
        <DialogTitle className="text-2xl tracking-tight">Enroll a computer</DialogTitle>
        <DialogDescription>Connect a Windows PC to this FleetCtrl Hub.</DialogDescription>
      </DialogHeader>
      <TabsList aria-label="Enrollment method" className="h-auto w-full rounded-none border-b bg-transparent p-0">
        <TabsTrigger value="desktop" className={tabStyle}><Monitor size={16} />Desktop app</TabsTrigger>
        <TabsTrigger value="cli" className={tabStyle}><Terminal size={16} />CLI with key</TabsTrigger>
      </TabsList>
      <TabsContent value="desktop" className="mt-0 min-h-0 overflow-y-auto">
        <Steps>
          <Step number={2} title="Connect to your Hub">
            <p>
              Open <strong>FleetCtrl</strong> from the Start menu and choose <strong>Continue as administrator</strong>.
              Paste this address into <strong>Hub URL</strong> and select <strong>Continue in browser</strong>.
            </p>
            <CopyValue label="Hub URL" value={hubUrl} />
          </Step>
          <Step number={3} title="Approve in your browser">
            <p>
              Verify your Hub administrator account, check the computer name and enter the code shown in the app.
              Approval won’t sign you in to the dashboard.
            </p>
          </Step>
        </Steps>
      </TabsContent>
      <TabsContent value="cli" className="mt-0 min-h-0 overflow-y-auto">
        <Steps>
          <Step number={2} title="Generate an enrollment key">
            <p>The key works once and expires in 24 hours.</p>
            {token ? (
              <CopyValue label="enrollment key" value={token} />
            ) : (
              <Button variant="outline" onClick={generate} disabled={pending}>
                <KeyRound />{pending ? "Generating…" : "Generate key"}
              </Button>
            )}
            {error && <p role="alert" className="text-destructive">{error}</p>}
          </Step>
          <Step number={3} title="Run PowerShell as administrator">
            <p>Open a new PowerShell window on the computer and run this command.</p>
            <CopyValue label="command" value={token ? command + token + '"' : ""}>
              {command}<span className="text-primary">{token || "ENROLLMENT_KEY"}</span>&quot;
            </CopyValue>
            {token && <p className="text-xs">Copy the key before closing. The command may appear in shell history.</p>}
          </Step>
        </Steps>
      </TabsContent>
      <footer className="flex items-center justify-between gap-4 border-t bg-muted/50 px-5 py-3 sm:px-7">
        <p className="text-xs leading-5 text-muted-foreground">The computer will appear in Fleet after its first check-in.</p>
        <DialogClose asChild><Button disabled={pending} size="sm" variant="outline">Done</Button></DialogClose>
      </footer>
    </Tabs>
  );
}

function Steps({ children }: { children: ReactNode }) {
  const release = useActiveClientUpdate();
  return (
    <ol className="px-5 py-6 sm:px-7">
      <Step number={1} title="Install FleetCtrl for Windows">
        {release?.hasInstaller ? (
          <Button asChild>
            <a href="/api/admin/client-updates/installer" download>
              <Download />Download MSI · {release.version}
            </a>
          </Button>
        ) : (
          <>
            <p>Download the <strong>.msi</strong> file from the release assets and run it on the computer.</p>
            <Button asChild>
              <a href="https://github.com/fleetctrl/fleetctrl-client/releases" target="_blank" rel="noopener noreferrer">
                <Download />Windows installer<ExternalLink className="size-3.5" />
              </a>
            </Button>
          </>
        )}
      </Step>
      {children}
    </ol>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-6 after:absolute after:top-8 after:bottom-1 after:left-3.5 after:w-px after:bg-border last:pb-0 last:after:hidden sm:gap-4">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-medium text-accent-foreground">
        {number}
      </span>
      <div className="min-w-0 flex-1 space-y-2.5 text-sm leading-5.5 text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">
        <h3 className="text-[15px] leading-7 font-semibold text-foreground">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function CopyValue({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (status !== "copied") return;
    const timeout = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timeout);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2 rounded-md border bg-secondary/60 py-1.5 pr-1.5 pl-3">
        <code className="min-w-0 flex-1 font-mono text-[13px] leading-5 wrap-anywhere text-foreground select-all">
          {children ?? value}
        </code>
        <Button
          variant="ghost" size="icon" className="size-8" disabled={!value} onClick={copy}
          aria-label={`Copy ${label}`} title={status === "copied" ? "Copied" : `Copy ${label}`}
        >
          {status === "copied" ? <Check className="text-success" /> : <Copy />}
        </Button>
      </div>
      <span role="status" className={status === "failed" ? "text-xs text-destructive" : "sr-only"}>
        {status === "failed" ? "Select the text and copy it manually." : status === "copied" ? "Copied" : ""}
      </span>
    </div>
  );
}
