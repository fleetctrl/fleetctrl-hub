import { QuickSwitch } from "./quick-switch";
import { Github } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ThemeSwitcher } from "./theme-switcher";

type Props = {
  children?: React.ReactNode;
  page?: string;
};

export function SiteHeader({ children, page }: Props) {
  return (
    <header className="sticky top-0 z-40 flex h-14 w-full items-center gap-2 bg-background px-4">
      <SidebarTrigger className="-ml-2 size-9 text-muted-foreground" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      {children || (page && <span className="text-sm font-medium">{page}</span>)}
      <div className="ml-auto flex items-center gap-1">
        <QuickSwitch />
        <ThemeSwitcher />
        <Button variant="ghost" asChild size="icon" className="hidden text-muted-foreground sm:flex">
          <a
            href="https://github.com/fleetctrl/fleetctrl-hub"
            rel="noopener noreferrer"
            target="_blank"
            aria-label="FleetCtrl on GitHub"
          >
            <Github />
          </a>
        </Button>
      </div>
    </header>
  );
}
