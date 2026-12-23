"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Link2, MailPlus, MoreHorizontal, Shield, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { PageHeading } from "@/components/page-heading";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Role } from "../../contract";
import { useDirectory, useUserActions, type Directory } from "../api";
import { authClient } from "../auth-client";

const roleNames = { user: "User", administrator: "Administrator" };
type Member = Directory["users"][number];
type Action =
  | { kind: "create" | "invite" }
  | { kind: "role" | "remove" | "security"; member: Member }
  | { kind: "revoke"; member: Directory["invitations"][number] };

function RoleBadge({ role }: { role: Role }) {
  return (
    <Badge variant={role === "administrator" ? "secondary" : "outline"}>
      {role === "administrator" && <Shield />} {roleNames[role]}
    </Badge>
  );
}

export function UsersPage() {
  const { data: session } = authClient.useSession();
  const { data, error, refetch } = useDirectory();
  const [action, setAction] = useState<Action>();
  return (
    <div className="grid w-full min-w-0 gap-6">
      <PageHeading title="Users" description="Manage who can access this Hub and what they can do.">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setAction({ kind: "create" })}>
            <UserPlus />
            Create user
          </Button>
          <Button onClick={() => setAction({ kind: "invite" })}>
            <MailPlus />
            Invite user
          </Button>
        </div>
      </PageHeading>
      {error && (
        <div role="alert">
          {error.message}{" "}
          <Button variant="link" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}
      {!data && !error && (
        <div className="animate-appear">
          <Spinner aria-label="Loading users" />
        </div>
      )}
      {data && (
        <>
          <div className="min-w-0 overflow-hidden rounded-xl border">
            <Table aria-label="Users">
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="pl-4">Account</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden sm:table-cell">Sign-in security</TableHead>
                  <TableHead className="hidden sm:table-cell">Joined</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.users.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell className="py-3 pl-4">
                      <div className="max-w-[40vw] truncate font-medium">
                        {member.name}
                        {session?.user.id === member.id && (
                          <span className="ml-2 text-xs text-muted-foreground">You</span>
                        )}
                      </div>
                      <div
                        className="max-w-[40vw] truncate text-xs text-muted-foreground"
                        title={member.email}
                      >
                        {member.email}
                      </div>
                    </TableCell>
                    <TableCell>
                      <RoleBadge role={member.role} />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {[
                        member.twoFactorEnabled && "Two-factor",
                        member.passkeys > 0 && `${member.passkeys} ${member.passkeys === 1 ? "passkey" : "passkeys"}`,
                      ].filter(Boolean).join(", ") || "Password only"}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {new Date(member.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      {session?.user.id !== member.id && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label={`Manage ${member.email}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setAction({ kind: "role", member })}>
                              <Shield />
                              Change role
                            </DropdownMenuItem>
                            {(member.twoFactorEnabled || member.passkeys > 0) && (
                              <DropdownMenuItem onSelect={() => setAction({ kind: "security", member })}>
                                <KeyRound />
                                Reset sign-in security
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => setAction({ kind: "remove", member })}
                            >
                              <Trash2 />
                              Remove user
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <section className="grid min-w-0 gap-3">
            <h2 className="font-semibold">Pending invitations</h2>
            <div className="divide-y rounded-xl border">
              {data.invitations.length === 0 && (
                <p className="p-4 text-sm text-muted-foreground">No pending invitations.</p>
              )}
              {data.invitations.map((member) => (
                <div key={member.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                  <Link2 className="hidden size-4 text-muted-foreground sm:block" />
                  <div className="min-w-0 flex-1 basis-36">
                    <div className="truncate font-medium" title={member.email}>
                      {member.email}
                    </div>
                    <div
                      className="text-xs text-muted-foreground"
                      title={new Date(member.expiresAt).toLocaleString()}
                    >
                      Expires {new Date(member.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                  <RoleBadge role={member.role} />
                  <Button size="sm" variant="outline" onClick={() => setAction({ kind: "revoke", member })}>
                    Revoke
                  </Button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {action && <UserDialog action={action} close={() => setAction(undefined)} />}
    </div>
  );
}

const titles = {
  invite: "Invite user",
  create: "Create user",
  role: "Change role",
  remove: "Remove user",
  security: "Reset sign-in security",
  revoke: "Revoke invitation",
};
const descriptions = {
  invite: "Create a single-use link to share privately. The recipient chooses their password.",
  create: "Set a password for the new account and share it securely.",
  role: "Changing the role signs this user out. Downgrading an administrator revokes their pending invitations.",
  remove: "This permanently deletes the account, ends its sessions and revokes its pending invitations.",
  security:
    "This turns off two-factor authentication, removes all passkeys and signs this user out. They can then sign in with their password alone.",
  revoke: "The recipient will no longer be able to use this invitation link.",
};

function UserDialog({ action, close }: { action: Action; close: () => void }) {
  const actions = useUserActions();
  const [role, setRole] = useState<Role>(action.kind === "role" ? action.member.role : "user");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const destructive = action.kind === "revoke" || action.kind === "remove" || action.kind === "security";

  async function submit(data: FormData) {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const email = String(data.get("email")).trim();
      switch (action.kind) {
        case "invite":
          setLink((await actions.invite({ email, role })).url);
          return;
        case "create":
          await actions.create({
            email,
            role,
            name: String(data.get("name")),
            password: String(data.get("password")),
          });
          toast.success("User created");
          break;
        case "role":
          await actions.changeRole(action.member.id, role);
          toast.success("Role updated");
          break;
        case "remove":
          await actions.remove(action.member.id);
          toast.success("User removed");
          break;
        case "security":
          await actions.resetSecurity(action.member.id);
          toast.success("Sign-in security reset");
          break;
        case "revoke":
          await actions.revoke(action.member.id);
          toast.success("Invitation revoked");
          break;
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !pending) close();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{link ? "Invitation ready" : titles[action.kind]}</DialogTitle>
          <DialogDescription>
            {link
              ? "Copy this link now and send it privately. It expires in seven days and can only be used once."
              : descriptions[action.kind]}
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <>
            <Input
              aria-label="Invitation link"
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Done
              </Button>
              <Button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                    setError("");
                  } catch {
                    setError("Select the link and copy it manually.");
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy link"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="grid min-w-0 gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            {"member" in action ? (
              <p className="break-all text-sm font-medium">{action.member.email}</p>
            ) : (
              <Label className="grid gap-2">
                Email address
                <Input name="email" type="email" required autoComplete="off" maxLength={254} />
              </Label>
            )}
            {action.kind === "create" && (
              <>
                <Label className="grid gap-2">
                  Full name
                  <Input name="name" required maxLength={128} autoComplete="off" />
                </Label>
                <Label className="grid gap-2">
                  Password
                  <Input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    placeholder="At least 8 characters"
                  />
                </Label>
              </>
            )}
            {!destructive && (
              <fieldset className="grid gap-2">
                <legend className="mb-2 text-sm font-medium">Role</legend>
                {(["user", "administrator"] as const).map((value) => (
                  <label
                    key={value}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5"
                  >
                    <input
                      type="radio"
                      name="role"
                      className="mt-1 accent-primary"
                      checked={role === value}
                      onChange={() => setRole(value)}
                    />
                    <span>
                      <span className="font-medium">{roleNames[value]}</span>
                      <span className="block text-xs text-muted-foreground">
                        {value === "user"
                          ? "View computers and manage your own account."
                          : "Manage the fleet, enrollment and user access."}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <DialogFooter>
              <Button type="button" disabled={pending} variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={destructive ? "destructive" : "default"}
                disabled={pending || (action.kind === "role" && role === action.member.role)}
              >
                {pending && <Spinner />}
                {action.kind === "invite" ? "Create link" : titles[action.kind]}
              </Button>
            </DialogFooter>
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
