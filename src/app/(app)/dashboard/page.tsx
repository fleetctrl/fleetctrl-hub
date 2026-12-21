import { DashboardContent } from "@/features/dashboard/ui";

export default function Dashboard() {
  const address = process.env.API_URL || process.env.SITE_URL;
  const url = address ? new URL(address) : undefined;
  // The Windows client adds /api to a bare origin. Preserve custom proxy paths.
  const path = url?.pathname.replace(/\/+$/, "") ?? "";
  const hubUrl = url && url.origin + (path === "/api" ? "" : path);
  return <DashboardContent hubUrl={hubUrl} />;
}
