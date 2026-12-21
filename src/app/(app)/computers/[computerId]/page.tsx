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
import { ComputerAssignments } from "@/features/apps/ui";
import { ComputerOverview, useComputer } from "@/features/computers/ui";
import { useParams } from "next/navigation";

export default function Computer() {
  const params = useParams();
  const computerId = params.computerId as string;

  const computer = useComputer(computerId);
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
              <BreadcrumbLink href={`/dashboard?device=${encodeURIComponent(computerId)}`}>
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
      <ComputerOverview computer={computer}>
        <ComputerAssignments key={computerId} computerId={computerId} />
      </ComputerOverview>
    </PageWrapper>
  );
}
