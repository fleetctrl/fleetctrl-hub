"use client";

import { PinnedComputers } from "@/features/dashboard/ui";
import Link from "next/link";
import { Boxes, KeyRound, Columns2, Monitor, RefreshCw, Users } from "lucide-react";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { Wordmark } from "@/components/wordmark";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";

const workspace = [
  { title: "Fleet", url: "/dashboard", icon: Columns2 },
  { title: "Computers", url: "/computers", icon: Monitor },
  { title: "Groups", url: "/groups", icon: Users },
  { title: "Apps", url: "/apps", icon: Boxes },
];

const management = [
  { title: "Enrollment keys", url: "/keys", icon: KeyRound },
  { title: "Client versions", url: "/client", icon: RefreshCw },
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="h-14 justify-center px-5">
        <Link className="flex w-fit" href="/dashboard" onClick={() => setOpenMobile(false)}>
          <Wordmark />
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-5 px-2 pt-2">
        <NavMain label="Workspace" items={workspace} />
        <NavMain label="Management" items={management} />
        <PinnedComputers />
      </SidebarContent>
      <SidebarFooter className="px-2 pb-3">
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
