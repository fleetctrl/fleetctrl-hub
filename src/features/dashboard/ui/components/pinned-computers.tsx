"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Pin, PinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from "@/components/ui/sidebar";
import { useComputers, useComputerStatus, type ComputerListItem } from "@/features/computers/ui";
import { authClient } from "@/features/auth/ui";

type Pins = { ids: string[]; toggle: (id: string) => void };
const PinContext = createContext<Pins | null>(null);

export function PinProvider({ children }: { children: ReactNode }) {
  const { data } = authClient.useSession();
  const key = data?.user.id ? "fleetctrl.pins." + data.user.id : null;
  const [pins, setPins] = useState<{ key: string; ids: string[] }>();
  useEffect(() => {
    if (!key) return;
    let ids: string[] = [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(parsed)) ids = parsed.filter((id): id is string => typeof id === "string");
    } catch {
      /* Storage is optional in private windows. */
    }
    setPins({ key, ids });
  }, [key]);

  const ids = pins?.key === key ? pins.ids : [];
  function toggle(id: string) {
    if (!key) return;
    const next = ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
    setPins({ key, ids: next });
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Pins remain available for this session. */
    }
  }

  return <PinContext.Provider value={key ? { ids, toggle } : null}>{children}</PinContext.Provider>;
}

export function PinButton({ id }: { id: string }) {
  const pins = useContext(PinContext);
  if (!pins) return null;
  const pinned = pins.ids.includes(id);
  const title = pinned ? "Unpin computer" : "Pin computer to sidebar";
  return (
    <Button
      title={title}
      aria-label={title}
      aria-pressed={pinned}
      variant="ghost"
      size="icon"
      className="size-7 text-muted-foreground aria-pressed:text-primary"
      onClick={() => pins.toggle(id)}
    >
      {pinned ? <PinOff /> : <Pin />}
    </Button>
  );
}

export function PinnedComputers() {
  const pins = useContext(PinContext);
  return pins?.ids.length ? <PinnedList ids={pins.ids} /> : null;
}

function PinnedList({ ids }: { ids: string[] }) {
  const computers = useComputers();
  const pinned = computers?.filter((computer) => ids.includes(computer.id));
  if (!pinned?.length) return null;
  return (
    <SidebarGroup className="p-0">
      <SidebarGroupLabel className="px-3 text-xs text-muted-foreground">Pinned</SidebarGroupLabel>
      <SidebarMenu>
        {pinned.map((computer) => (
          <PinnedItem key={computer.id} computer={computer} />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function PinnedItem({ computer }: { computer: ComputerListItem }) {
  const { setOpenMobile } = useSidebar();
  const { isOnline } = useComputerStatus(computer.id, computer.lastConnection);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild className="gap-3 px-3 text-[13px]">
        <Link
          href={`/dashboard?device=${encodeURIComponent(computer.id)}`}
          onClick={() => setOpenMobile(false)}
        >
          <span
            className={`size-2 shrink-0 rounded-full ${isOnline ? "bg-emerald-500" : "bg-zinc-400"}`}
            aria-label={isOnline ? "Online" : "Offline"}
          />
          <span>{computer.name}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
