import { Link, useRouteContext } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { useState } from "react";

import logo from "@/assets/bakery-logo.png";
import { DemoBar } from "@/components/app/demo-bar";
import { useMyCustomer } from "@/hooks/use-customers";
import { supabase } from "@/lib/api/client";
import { forgetSavedAdminSession } from "@/lib/demo/demo-mode";
import { cn } from "@/lib/utils";

// במצב הדגמה — התנתקות רק מהמכשיר הזה: כל המנהלים חולקים את משתמש ההדגמה, והתנתקות גלובלית
// (ברירת המחדל) הייתה מנתקת גם מנהל אחר שנמצא בהדגמה באותו זמן.
async function logout(isDemo: boolean) {
  forgetSavedAdminSession();
  await supabase.auth.signOut(isDemo ? { scope: "local" } : undefined);
  window.location.href = "/login";
}

const NAV = [
  { to: "/catalog", label: "הזמנה חדשה" },
  { to: "/orders", label: "ההזמנות שלי" },
  { to: "/recurring", label: "הזמנות קבועות" },
  { to: "/business", label: "פרטי העסק" },
  { to: "/contact", label: "יצירת קשר" },
] as const;

/** בטלפון ובטאבלט — כמו תמיד. בדסקטופ (lg ומעלה), כמו הכותרת של הניהול: על כל רוחב המסך
 * (ב-`topBar` של `AppShell`), נמוכה יותר, עם קו דק במקום צל — הברכה וכפתור התפריט מימין, הלוגו
 * והשם משמאל (כמו בטלפון). `children` (כותרת המסך, קטגוריות, חיפוש) מתחת. */
export function AppHeader({ children }: { children?: React.ReactNode | undefined }) {
  const [open, setOpen] = useState(false);
  const { customer } = useMyCustomer();

  return (
    <header className="sticky top-0 z-20 bg-canvas shadow-header lg:border-b lg:border-border lg:shadow-none">
      <DemoBar />
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5 md:px-5 lg:max-w-none lg:px-8 lg:py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="תפריט"
            onClick={() => setOpen(true)}
            className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] border border-border bg-transparent text-heading md:size-[38px]"
          >
            <Menu className="size-[18px]" strokeWidth={2.2} />
          </button>
          <div className="text-right lg:flex lg:items-baseline lg:gap-1 lg:whitespace-nowrap">
            <div className="text-[10px] text-muted-foreground lg:text-[13px]">שלום,</div>
            <div className="text-xs font-semibold text-foreground md:text-[13px]">{customer?.name ?? ""}</div>
          </div>
        </div>
        <Link to="/" className="flex min-w-0 items-center gap-2 no-underline lg:gap-2.5">
          <div className="flex flex-col items-center text-xs leading-[1.25] font-bold whitespace-nowrap text-heading md:text-[13px] lg:flex-row lg:gap-1 lg:text-[15px]">
            <div>מאפיית</div>
            <div>שני האופים</div>
          </div>
          <img
            src={logo}
            alt="לוגו מאפיית שני האופים"
            className="size-[34px] shrink-0 object-contain md:size-[38px]"
          />
        </Link>
      </div>
      {children}
      {open ? <SideMenu onClose={() => setOpen(false)} /> : null}
    </header>
  );
}

function SideMenu({ onClose }: { onClose: () => void }) {
  const { auth } = useRouteContext({ from: "__root__" });
  const isDemo = auth?.isDemo ?? false;
  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="סגירת התפריט"
        onClick={onClose}
        className="absolute inset-0 bg-[rgba(32,21,24,0.5)]"
      />
      <nav className="relative flex h-full w-[264px] flex-col bg-canvas p-4 shadow-header">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[15px] font-bold text-heading">תפריט</span>
          <button
            type="button"
            aria-label="סגירה"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-[10px] border border-border text-heading"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              search={(item.to === "/catalog" ? { copy: 1 } : {}) as never}
              onClick={onClose}
              className={cn(
                "rounded-xl border border-border bg-card px-3.5 py-3 text-[13.5px] font-semibold text-foreground no-underline",
              )}
              activeProps={{ className: "border-primary bg-primary-soft text-primary" }}
              activeOptions={{ exact: false }}
            >
              {item.label}
            </Link>
          ))}
        </div>
        <div className="mt-auto flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => void logout(isDemo)}
            className="rounded-xl border border-border bg-transparent px-3.5 py-3 text-[12.5px] font-semibold text-muted-foreground"
          >
            התנתקות
          </button>
        </div>
      </nav>
    </div>
  );
}
