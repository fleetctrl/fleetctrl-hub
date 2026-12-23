"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "../auth-client";

export function DashboardAccess({ children }: { children: ReactNode }) {
  const { data: session, isPending, error } = authClient.useSession();
  const pathname = usePathname();
  const router = useRouter();
  const allowed =
    session?.user.role === "administrator" ||
    ["/", "/account", "/dashboard", "/computers"].includes(pathname) ||
    pathname.startsWith("/computers/");

  useEffect(() => {
    if (isPending || error) return;
    if (!session) router.replace("/sign-in");
    else if (!allowed) router.replace("/dashboard");
  }, [session, allowed, isPending, error, router]);

  if (error)
    return (
      <p role="alert" className="p-6">
        Unable to check your session. Refresh to try again.
      </p>
    );
  if (!session || !allowed)
    return (
      <div className="m-auto animate-appear">
        <Spinner aria-label="Checking access" />
      </div>
    );
  return children;
}
