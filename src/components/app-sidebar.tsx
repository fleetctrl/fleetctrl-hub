"use client";

import Link from "next/link";
import {
  Boxes,
  KeyRound,
  LayoutDashboard,
  Monitor,
  RefreshCw,
  Users,
} from "lucide-react";
import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { Wordmark } from "@/components/wordmark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";

const workspace = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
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
      <SidebarHeader className="h-20 justify-center px-6">
        <Link
          className="flex w-fit"
          href="/dashboard"
          onClick={() => setOpenMobile(false)}
        >
          <Wordmark />
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-7 px-3 pt-3">
        <NavMain label="Workspace" items={workspace} />
        <NavMain label="Management" items={management} />
      </SidebarContent>
      <SidebarFooter className="border-t p-3">
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
