import { ThemeSwitcher } from "@/components/theme-switcher";
import { Wordmark } from "@/components/wordmark";
import { globalMetaTitle } from "@/lib/meta";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: `Sign In - ${globalMetaTitle}`,
};

export default function SignInLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-svh bg-card lg:grid-cols-2 lg:p-4">
      <div className="flex flex-col px-6 py-6 sm:px-10 lg:pr-14">
        <header className="flex items-center justify-between">
          <Wordmark />
          <ThemeSwitcher />
        </header>
        <div className="mx-auto flex w-full max-w-[390px] flex-1 items-center pt-12 pb-20">
          {children}
        </div>
      </div>
      <aside className="relative hidden min-h-[620px] flex-col items-center justify-center overflow-hidden rounded-3xl bg-[#111217] text-white lg:flex">
        <div className="absolute inset-0 bg-[url(/isometric-grid.svg)] [mask-image:radial-gradient(ellipse_at_50%_42%,black_25%,transparent_78%)]" />
        <div className="relative w-full max-w-[min(94vh,960px)] aspect-[760/620] bg-[url(/fleet.svg)] bg-contain bg-center bg-no-repeat" />
        <div className="relative px-10 text-center">
          <h2 className="text-[clamp(1.75rem,2.4vw,2.5rem)] font-semibold tracking-tight">
            Your fleet, connected.
          </h2>
          <p className="mx-auto mt-3 max-w-sm text-base leading-relaxed text-[#b3b5bf]">
            Manage computers, deploy apps, and track updates from one place.
          </p>
        </div>
      </aside>
    </main>
  );
}
