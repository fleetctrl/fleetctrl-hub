"use client";
import { useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useForm } from "react-hook-form";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Copy, Cpu, Monitor, Network, KeyRound, Cable } from "lucide-react";
import { copyConnection } from "../../clipboard";
import { cn, relativeTime } from "@/lib/utils";
import type { ComputerDetail } from "../../api";
import { useComputerDetailTab, type ComputerTasks } from "../../hooks/use-computer-detail-tab";
import { useComputerStatus } from "../../presence";

type Detail = NonNullable<ReturnType<typeof useComputerDetailTab>>;

type Props = {
  detail: Detail;
  onActivity?: () => void;
};

type ComputerData = ComputerDetail;

export const passwordSchema = z
  .string()
  .min(8, { message: "Password must be at least 8 characters long" })
  .regex(/[A-Z]/, {
    message: "Password must contain at least one uppercase letter",
  })
  .regex(/\d/, {
    message: "Password must contain at least one number",
  });

export const passwordFormSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords must match",
    path: ["confirmPassword"],
  });

type ChangePasswordFormValues = z.infer<typeof passwordFormSchema>;

const changeNetworkStringSchema = z.object({
  networkString: z.string().min(1, { message: "Network string is required" }),
});

type ChangeNetworkStringSchema = z.infer<typeof changeNetworkStringSchema>;

const taskStatusVariant = {
  SUCCESS: "success",
  PENDING: "warning",
  IN_PROGRESS: "secondary",
  ERROR: "destructive",
} satisfies Record<string, "success" | "warning" | "destructive" | "secondary">;

export default function ComputerDetailTabs({ detail, onActivity }: Props) {
  if (detail.status === "loading") {
    return (
      <div className="flex w-full flex-col gap-6 py-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-8 w-56" />
        </div>
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (detail.status === "notFound") {
    return <div className="py-6 text-sm text-muted-foreground">Computer not found.</div>;
  }

  return <Inspector key={detail.computer.id} detail={detail} onActivity={onActivity} />;
}

function Inspector({ detail, onActivity }: Props & { detail: Extract<Detail, { status: "ready" }> }) {
  const {
    computer,
    tasks,
    openChangeNetwork,
    setOpenChangeNetwork,
    openChangePassword,
    setOpenChangePassword,
  } = detail;
  const [tab, setTab] = useState("overview");
  const { isOnline, lastConnection } = useComputerStatus(computer.id, computer.lastConnection);
  const hardware = computer.hardware;
  const rustdesk = computer.rustdeskId;
  const createTask: ComputerTasks["createTask"] = async (args) => {
    const result = await detail.createTask(args);
    onActivity?.();
    setTab("activity");
    return result;
  };

  return (
    <div className="@container w-full min-w-0">
      <div className="flex items-center gap-4 py-5">
        <div aria-hidden className="relative hidden w-[72px] shrink-0 @sm:block">
          <div className="aspect-[1.55] rounded-[5px] border-[3px] border-[#28282f] bg-[url(/ribbons.svg)] bg-cover shadow-sm" />
          <div className="mx-auto h-2 w-3 bg-gradient-to-b from-zinc-500 to-zinc-300" />
          <div className="mx-auto h-0.5 w-8 rounded-full bg-zinc-400" />
        </div>
        <div className="min-w-0">
          <h1 className="break-all text-xl font-semibold tracking-tight">
            {computer.name || "Unnamed computer"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
            <span className={cn("size-2 rounded-full", isOnline ? "bg-emerald-500" : "bg-zinc-400")} />
            <span className="font-medium text-foreground">{isOnline ? "Online" : "Offline"}</span>
            <span>·</span>
            <span title={lastConnection ? new Date(lastConnection).toLocaleString() : undefined}>
              {lastConnection ? "Last seen " + relativeTime(lastConnection) : "Never seen"}
            </span>
          </div>
        </div>
      </div>
      <div className="mb-6 flex flex-wrap gap-2">
        {rustdesk != null && (
          <Button size="sm" onClick={() => copyConnection(rustdesk)}>
            <Copy />
            Copy RustDesk command
          </Button>
        )}
        <ChangePasswordDialog
          computer={computer}
          open={openChangePassword}
          setOpen={setOpenChangePassword}
          createTask={createTask}
        />
        <ChangeNetworkStringDialog
          computer={computer}
          open={openChangeNetwork}
          setOpen={setOpenChangeNetwork}
          createTask={createTask}
        />
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (value === "activity") onActivity?.();
          setTab(value);
        }}
      >
        <TabsList className="h-auto w-full justify-start gap-5 rounded-none border-b bg-transparent p-0 [&_button]:cursor-pointer [&_button]:rounded-none [&_button]:border-b-2 [&_button]:border-transparent [&_button]:px-0 [&_button]:pb-2.5 [&_button]:text-[13px] [&_button[data-state=active]]:border-primary [&_button[data-state=active]]:shadow-none">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="activity">Activity{tasks?.length ? ` (${tasks.length})` : ""}</TabsTrigger>
        </TabsList>
        <TabsContent
          value="overview"
          className="mt-5 grid gap-6 pb-5 @min-[650px]:grid-cols-2 @min-[650px]:gap-x-10"
        >
          <section>
            <SectionTitle>
              <Monitor />
              System
            </SectionTitle>
            <dl>
              <DetailRow label="User">{computer.loginUser || "—"}</DetailRow>
              <DetailRow label="Operating system">
                {computer.os ?? "—"} {computer.osVersion}
              </DetailRow>
              <DetailRow label="Client version">{computer.clientVersion ?? "—"}</DetailRow>
              <DetailRow label="Last check-in">
                {lastConnection ? new Date(lastConnection).toLocaleString() : "—"}
              </DetailRow>
              <DetailRow label="Enrolled">{new Date(computer.createdAt).toLocaleDateString()}</DetailRow>
            </dl>
          </section>
          <section>
            <SectionTitle>
              <Network />
              Remote access
            </SectionTitle>
            <dl>
              <DetailRow label="RustDesk ID">
                <CopyValue value={rustdesk?.toString()} label="RustDesk ID" />
              </DetailRow>
              <DetailRow label="IP address">
                <CopyValue value={computer.ip} label="IP address" />
              </DetailRow>
              {computer.intuneId && (
                <DetailRow label="Intune ID">
                  <CopyValue value={computer.intuneId} label="Intune ID" />
                </DetailRow>
              )}
            </dl>
          </section>
          <section className="@min-[650px]:col-span-2">
            <SectionTitle>
              <Cpu />
              Hardware
            </SectionTitle>
            {hardware ? (
              <dl>
                <DetailRow label="Processor">{hardware.cpu_name}</DetailRow>
                <DetailRow label="CPU topology">
                  {hardware.cpu_cores} cores · {hardware.cpu_logical_processors} logical processors
                </DetailRow>
                <DetailRow label="Memory">{formatBytes(hardware.ram_bytes)}</DetailRow>
                <DetailRow label={`Windows drive ${hardware.system_drive}`}>
                  {formatBytes(hardware.system_drive_free_bytes)} free of{" "}
                  {formatBytes(hardware.system_drive_total_bytes)}
                  <Progress
                    aria-label="Disk space used"
                    className="mt-2 h-1.5 max-w-xs border-0"
                    value={100 * (1 - hardware.system_drive_free_bytes / hardware.system_drive_total_bytes)}
                  />
                </DetailRow>
                <DetailRow label="Last inventory">
                  {computer.lastInventoryAt ? new Date(computer.lastInventoryAt).toLocaleString() : "—"}
                </DetailRow>
              </dl>
            ) : (
              <p className="py-2 text-[13px] text-muted-foreground">
                This computer hasn’t reported its hardware yet.
              </p>
            )}
          </section>
        </TabsContent>
        <TabsContent value="activity" aria-live="polite">
          {tasks?.length ? (
            <ol className="divide-y">
              {[...tasks].reverse().map((task) => (
                <li key={task.id} className="py-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {task.taskType === "SET_PASSWD"
                        ? "Change RustDesk password"
                        : task.taskType === "SET_NETWORK_STRING"
                          ? "Change network"
                          : task.taskType}
                    </span>
                    <Badge variant={taskStatusVariant[task.status]}>
                      {
                        {
                          PENDING: "Queued",
                          IN_PROGRESS: "In progress",
                          SUCCESS: "Completed",
                          ERROR: "Failed",
                        }[task.status]
                      }
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(task.createdAt).toLocaleString()}
                  </p>
                  {task.error && <p className="mt-2 break-words text-destructive">{task.error}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              {tasks ? "No tasks have been sent to this computer." : "Loading activity…"}
            </p>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CopyValue({ value, label }: { value?: string; label: string }) {
  if (!value) return "—";
  return (
    <button
      className="flex max-w-full cursor-pointer items-center gap-2 break-all text-left font-mono text-xs hover:text-primary"
      aria-label={`Copy ${label} ${value}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast.success(`${label} copied`);
        } catch {
          toast.error("Clipboard unavailable");
        }
      }}
    >
      {value}
      <Copy className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
}

function formatBytes(bytes: number) {
  return `${(bytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 1 })} GiB`;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
      {children}
    </h2>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[min(40%,9rem)_minmax(0,1fr)] items-baseline gap-3 border-b border-border/70 py-2 text-[13px] last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function ChangePasswordDialog({
  computer,
  open,
  setOpen,
  createTask,
}: {
  computer: ComputerData;
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  createTask: ComputerTasks["createTask"];
}) {
  const form = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: ChangePasswordFormValues) {
    const taskData = {
      password: values.password,
    };

    try {
      await createTask({
        taskType: "SET_PASSWD",
        taskData: taskData,
        computerId: computer.id,
      });
      toast.success("Password change task created");
      setOpen(false);
      form.reset();
    } catch (error) {
      toast.error("Failed to change password");
      console.error(error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <KeyRound />
          Change password
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set new RustDesk password</DialogTitle>
          <DialogDescription>
            This task will run on <strong>{computer.name}</strong> at its next check-in.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>New Password</FormLabel>
                  <FormControl>
                    <Input type="password" {...field} />
                  </FormControl>
                  <FormDescription>
                    Must be at least 8 characters, contain one uppercase letter and one number.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm Password</FormLabel>
                  <FormControl>
                    <Input type="password" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" disabled={form.formState.isSubmitting} className="w-full">
              Change Password
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function ChangeNetworkStringDialog({
  computer,
  open,
  setOpen,
  createTask,
}: {
  computer: ComputerData;
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  createTask: ComputerTasks["createTask"];
}) {
  const form = useForm<ChangeNetworkStringSchema>({
    resolver: zodResolver(changeNetworkStringSchema),
    defaultValues: {
      networkString: "",
    },
  });

  async function onSubmit(values: ChangeNetworkStringSchema) {
    const taskData = {
      networkString: values.networkString,
    };

    try {
      await createTask({
        taskType: "SET_NETWORK_STRING",
        taskData: taskData,
        computerId: computer.id,
      });
      toast.success("Network string change task created");
      setOpen(false);
      form.reset();
    } catch (error) {
      toast.error("Failed to change network string");
      console.error(error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Cable />
          Change network
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change Network</DialogTitle>
          <DialogDescription>
            This task will run on <strong>{computer.name}</strong> at its next check-in.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="networkString"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Network String</FormLabel>
                  <FormControl>
                    <Input type="text" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" disabled={form.formState.isSubmitting} className="w-full">
              Change Network
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
