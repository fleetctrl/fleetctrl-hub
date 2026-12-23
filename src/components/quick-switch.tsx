"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AppWindow,
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  Monitor,
  Search,
  Boxes,
  Plus,
  KeyRound,
  Users,
  UserRoundCog,
  RefreshCw,
  Columns2,
} from "lucide-react";
import { useIsAdministrator } from "@/features/auth/ui";
import { useApps } from "@/features/apps/ui";
import { matchesComputer, useComputers } from "@/features/computers/ui";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./ui/dialog";
import { cn } from "@/lib/utils";

const pages = [
  { title: "Fleet", href: "/dashboard", icon: Columns2 },
  { title: "Software", href: "/software", icon: AppWindow },
  { title: "Groups", href: "/groups", icon: Users },
  { title: "Apps", href: "/apps", icon: Boxes },
  { title: "Create app", href: "/apps/create", icon: Plus },
  { title: "Users", href: "/users", icon: UserRoundCog },
  { title: "Enrollment keys", href: "/keys", icon: KeyRound },
  { title: "Client versions", href: "/client", icon: RefreshCw },
].map((item) => ({ ...item, hint: "Page" }));

export function QuickSwitch() {
  const [open, setOpen] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          aria-label="Quick switch"
          className="flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-muted-foreground hover:text-foreground sm:mr-2 sm:w-52 sm:border sm:bg-card/80 sm:shadow-xs"
        >
          <Search size={15} />
          <span className="hidden sm:inline">Quick switch</span>
          <kbd className="ml-auto hidden text-xs sm:inline">{mac ? "⌘ K" : "Ctrl K"}</kbd>
        </button>
      </DialogTrigger>
      <DialogContent
        className="gap-0 overflow-hidden p-0 sm:max-w-xl"
        showCloseButton={false}
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Quick switch</DialogTitle>
        {open && <Picker close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Picker({ close }: { close: () => void }) {
  const [input, setInput] = useState("");
  const [index, setIndex] = useState(0);
  const router = useRouter();
  const computers = useComputers();
  const admin = useIsAdministrator();
  const apps = useApps(admin);
  const term = input.trim().toLowerCase();
  const results = [
    ...pages.filter((item) => (admin || item.href === "/dashboard") && item.title.toLowerCase().includes(term)),
    ...(computers ?? [])
      .filter((item) => matchesComputer(item, term))
      .slice(0, 20)
      .map((item) => ({
        title: item.name,
        href: `/dashboard?device=${encodeURIComponent(item.id)}`,
        icon: Monitor,
        hint: item.loginUser || item.ip || "Computer",
      })),
    ...(admin && apps ? apps : [])
      .filter((item) => item.displayName.toLowerCase().includes(term))
      .slice(0, 20)
      .map((item) => ({
        title: item.displayName,
        href: `/apps/${item.id}`,
        icon: Boxes,
        hint: "App",
      })),
  ];
  const active = Math.min(index, results.length - 1);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  function go(href: string) {
    close();
    router.push(href);
  }
  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        <Search size={18} className="text-muted-foreground" />
        <input
          role="combobox"
          aria-label="Find a computer, app or page"
          aria-expanded
          aria-controls="switch-results"
          aria-activedescendant={active >= 0 ? `choice-${active}` : undefined}
          className="h-14 min-w-0 flex-1 text-[15px] outline-none"
          placeholder={admin ? "Find a computer, app or page…" : "Find a computer…"}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || !results.length) return;
            if (event.key === "Enter") go(results[active].href);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setIndex((active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
            }
          }}
        />
        <kbd className="text-xs text-muted-foreground">Esc</kbd>
      </div>
      <div
        role="listbox"
        id="switch-results"
        aria-label="Results"
        className="max-h-[50dvh] overflow-auto p-1.5"
      >
        {results.map(({ title, href, icon: Icon, hint }, i) => (
          <button
            key={href}
            role="option"
            aria-selected={i === active}
            id={`choice-${i}`}
            ref={i === active ? current : null}
            tabIndex={-1}
            onClick={() => go(href)}
            className={cn(
              "flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-sm hover:bg-muted",
              i === active && "bg-accent text-accent-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="truncate">{title}</span>
            <span className="ml-auto max-w-[36%] truncate text-xs text-muted-foreground">{hint}</span>
          </button>
        ))}
        {!results.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {!computers || (admin && !apps) ? "Searching…" : "No results"}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1 border-t bg-muted px-4 py-2 text-xs text-muted-foreground">
        <ArrowUp size={12} />
        <ArrowDown size={12} /> Navigate <CornerDownLeft size={12} className="ml-3" /> Open
      </div>
    </>
  );
}
