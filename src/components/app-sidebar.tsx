"use client";

import { useIsAdministrator } from "@/features/auth/ui";
import { PinnedComputers } from "@/features/dashboard/ui";
import Link from "next/link";
import { AppWindow, Boxes, KeyRound, Columns2, RefreshCw, Users, UserRoundCog } from "lucide-react";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { Wordmark } from "@/components/wordmark";
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";

const workspace = [
  { title: "Fleet", url: "/dashboard", icon: Columns2 },
  { title: "Software", url: "/software", icon: AppWindow },
  { title: "Groups", url: "/groups", icon: Users },
  { title: "Apps", url: "/apps", icon: Boxes },
];

const management = [
  { title: "Users", url: "/users", icon: UserRoundCog },
  { title: "Enrollment keys", url: "/keys", icon: KeyRound },
  { title: "Client versions", url: "/client", icon: RefreshCw },
];

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const admin = useIsAdministrator();
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="h-14 justify-center px-5">
        <Link className="flex w-fit" href="/dashboard" onClick={() => setOpenMobile(false)}>
          <Wordmark />
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-5 px-2 pt-2">
        <NavMain label="Workspace" items={admin ? workspace : workspace.slice(0, 1)} />
        {admin && <NavMain label="Management" items={management} />}
        <PinnedComputers />
      </SidebarContent>
      <SidebarFooter className="px-2 pb-3">
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
