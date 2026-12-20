import type { ReactNode } from "react";

type PageHeadingProps = {
  title: string;
  description: ReactNode;
  children?: ReactNode;
};

export function PageHeading({ title, description, children }: PageHeadingProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="mt-1 text-sm text-muted-foreground">{description}</div>
      </div>
      {children}
    </div>
  );
}
