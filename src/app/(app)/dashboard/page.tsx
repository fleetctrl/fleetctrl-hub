import { SiteHeader } from "@/components/site-header";
import { DashboardContent } from "@/features/dashboard/ui";

export default function Dashboard() {
  return (
    <div className="flex h-dvh min-w-0 flex-col">
      <SiteHeader page="Fleet" />
      <DashboardContent />
    </div>
  );
}
