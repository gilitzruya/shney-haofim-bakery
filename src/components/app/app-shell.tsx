import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "@tanstack/react-router";

import { CreditFooter } from "@/components/app/credit-footer";
import { cn } from "@/lib/utils";
import heroImage from "@/assets/home-hero.jpg";

/** The mobile-first app canvas used by every screen in the handoff. `topBar` נפרש על כל רוחב המסך,
 * מעל עמודת התוכן הממורכזת (הכותרת של הניהול). */
export function AppShell({
  children,
  className,
  topBar,
}: {
  children?: ReactNode | undefined;
  className?: string | undefined;
  topBar?: ReactNode | undefined;
}) {
  return (
    <div dir="rtl" lang="he" className={cn("relative min-h-screen bg-background print:bg-white", className)}>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat print:hidden"
        style={{ backgroundImage: `url(${heroImage})` }}
      />
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-foreground/10 print:hidden" />
      {topBar}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[430px] flex-col md:max-w-[834px] lg:max-w-[1120px] print:max-w-none">
        <div className="flex flex-1 flex-col">{children}</div>
        <CreditFooter />
      </div>
    </div>
  );
}

export function PageTitleBar({
  title,
  backTo,
  onBack,
  className,
}: {
  title: string;
  backTo?: string;
  onBack?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const router = useRouter();
  return (
    <div className={cn("mx-auto flex w-full max-w-5xl items-center gap-2.5 px-3.5 pt-0.5 pb-3 md:px-5", className)}>
      <button
        type="button"
        aria-label="חזרה"
        onClick={() => (onBack ? onBack() : backTo ? router.navigate({ to: backTo }) : router.history.back())}
        className="flex size-[30px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground"
      >
        <ChevronLeft className="size-4 rotate-180" />
      </button>
      <h1 className="text-[19px] font-bold text-foreground">{title}</h1>
    </div>
  );
}

export function Section({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <div className={cn("mx-auto w-full max-w-5xl flex-1 px-3.5 md:px-5", className)}>{children}</div>;
}
