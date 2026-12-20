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
    <main className="grid min-h-svh place-items-center bg-[url(/ribbons.svg)] bg-cover bg-center px-4 py-10 dark:bg-blend-multiply dark:bg-[#797c9c]">
      <section className="w-full max-w-[390px] rounded-[20px] border border-white/50 bg-card/95 p-1.5 shadow-[0_20px_70px_-12px_#19236955,0_1px_4px_#23224c21] dark:border-white/10">
        <header className="flex items-center justify-between py-1.5 pr-2 pl-4">
          <Wordmark />
          <ThemeSwitcher />
        </header>
        <div className="grid min-h-80 place-items-center rounded-[14px] border bg-card px-6 py-7 shadow-xs sm:px-7">
          {children}
        </div>
      </section>
    </main>
  );
}
