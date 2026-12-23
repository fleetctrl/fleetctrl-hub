"use client";
import PageWrapper from "@/components/page-wrapper";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ComputerInspector, useInspectorTab } from "@/features/dashboard/ui";
import { useComputer } from "@/features/computers/ui";
import { useParams } from "next/navigation";

export default function Computer() {
  const params = useParams();
  const computerId = params.computerId as string;

  const computer = useComputer(computerId);
  const tab = useInspectorTab();
  const title =
    computer === undefined
      ? "Loading..."
      : computer === null
        ? "Computer not found"
        : computer.name || "Unnamed computer";

  return (
    <PageWrapper
      siteHeader={
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink
                href={`/dashboard?device=${encodeURIComponent(computerId)}${tab.value === "overview" ? "" : `&tab=${tab.value}`}`}
              >
                Fleet
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      }
    >
      {/* Viewport without the site header, margins, padding and border of the page. */}
      <div className="flex h-[calc(100dvh-7rem-2px)] w-full min-w-0 flex-col">
        <ComputerInspector key={computerId} computer={computer} tab={tab} />
      </div>
    </PageWrapper>
  );
}
