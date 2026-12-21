"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export function NavMain({
  label,
  items,
}: {
  label: string;
  items: { title: string; url: string; icon: LucideIcon }[];
}) {
  const path = usePathname();
  const pathname = path.startsWith("/computers/") ? "/dashboard" : path;
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarGroup className="p-0">
      <SidebarGroupLabel className="px-3 text-xs font-medium text-muted-foreground">
        {label}
      </SidebarGroupLabel>
      <SidebarMenu className="gap-0.5">
        {items.map((item) => {
          const active =
            pathname === item.url || pathname.startsWith(item.url + "/");
          return (
            <SidebarMenuItem key={item.url}>
              <SidebarMenuButton
                asChild
                isActive={active}
                className="h-9 gap-2.5 px-3 text-[13px] data-[active=true]:shadow-xs [&>svg]:size-4"
              >
                <Link
                  href={item.url}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpenMobile(false)}
                >
                  <item.icon />
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
