import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SoftwareOverview } from "@/features/computers/ui";
import { globalMetaTitle } from "@/lib/meta";

export const metadata: Metadata = {
  title: `Software - ${globalMetaTitle}`,
};

export default function SoftwarePage() {
  return (
    <div className="flex h-dvh min-w-0 flex-col">
      <SiteHeader page="Software" />
      <SoftwareOverview />
    </div>
  );
}
