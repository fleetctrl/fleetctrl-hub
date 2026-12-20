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
      <div className="flex min-w-0 flex-col items-center px-4 pt-6 sm:px-6 lg:px-8 lg:pt-9 xl:px-10">
        <div className="flex w-full max-w-320 min-w-0 flex-col justify-center items-center">
          {children}
        </div>
      </div>
    </div>
  );
}
