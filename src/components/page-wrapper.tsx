import { ReactNode } from "react";
import { SiteHeader } from "./site-header";

type Props = {
  children: ReactNode;
  siteHeader?: ReactNode;
};

export default function PageWrapper({ children, siteHeader }: Props) {
  return (
    <div className="min-w-0">
      <SiteHeader>{siteHeader}</SiteHeader>
      <div className="workspace-pane mx-2 mb-2 flex min-h-[calc(100dvh-4rem)] flex-col items-center px-4 py-6 sm:px-6 md:ml-0 lg:px-8">
        <div className="flex w-full max-w-320 min-w-0 flex-col justify-center items-center">{children}</div>
      </div>
    </div>
  );
}
