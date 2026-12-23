import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Eye, LogOut, Menu, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/app/app-shell";
import { LogoutDialog } from "@/components/app/logout-dialog";
import logo from "@/assets/bakery-logo.png";
import { startDemo } from "@/lib/demo/demo-mode";
import { cn } from "@/lib/utils";

export const ADMIN_NAV = [
  { to: "/admin", label: "דף הבית" },
  { to: "/admin/orders", label: "הזמנות" },
  { to: "/admin/customers", label: "לקוחות" },
  { to: "/admin/products", label: "מוצרים" },
  { to: "/admin/reports/distribution", label: "דוח חלוקה" },
  { to: "/admin/reports/production", label: "דוח ייצור ואפייה" },
  { to: "/admin/documents", label: "מסמכים" },
  { to: "/admin/cutoff", label: "שעות סגירה" },
] as const;

/** "צפייה כלקוח" (החלטה 45) — ממשק הלקוח המלא בתור לקוח ההדגמה. */
async function viewAsCustomer() {
  try {
    await startDemo();
  } catch {
    toast.error("לא הצלחנו לפתוח את מצב ההדגמה");
  }
}

/** מעטפת מסכי הניהול — נשענת על אותו קנבס ושפה ויזואלית של צד הלקוח. `header` נכנס לתוך
 * הכותרת הדביקה (כמו `children` של `AppHeader` בצד הלקוח) — למשל קטגוריות וחיפוש בבורר מוצרים. */
export function AdminShell({ children, header }: { children: ReactNode; header?: ReactNode | undefined }) {
  return (
    <AppShell topBar={<AdminHeader>{header}</AdminHeader>}>
      <div className="relative z-10 flex w-full flex-1 flex-col">{children}</div>
    </AppShell>
  );
}

/** הכותרת נפרשת על כל רוחב המסך. בטלפון ובטאבלט (עד lg) — כמו קודם: כפתור תפריט, השם והלוגו.
 * בדסקטופ (lg ומעלה) — שלושה אזורים: לוגו ושם (ימין), הניווט כטקסט נקי (מרכז), ו"צפייה כלקוח"
 * והתנתקות (שמאל), עם קו הפרדה דק בתחתית במקום צל. */
function AdminHeader({ children }: { children?: ReactNode | undefined }) {
  const [open, setOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 bg-canvas shadow-header lg:border-b lg:border-border lg:shadow-none">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5 md:px-5 lg:max-w-none lg:gap-4 lg:px-5 lg:py-2.5 xl:gap-6 xl:px-8">
        <div className="flex shrink-0 items-center gap-2 lg:gap-2.5">
          <button
            type="button"
            aria-label="תפריט ניהול"
            onClick={() => setOpen(true)}
            className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] border border-border bg-transparent text-heading lg:hidden"
          >
            <Menu className="size-[18px]" strokeWidth={2.2} />
          </button>
          <Link to="/admin" className="hidden shrink-0 lg:block" aria-label="דף הבית">
            <img src={logo} alt="לוגו מאפיית שני האופים" className="size-[38px] object-contain" />
          </Link>
          <div className="flex flex-col text-right">
            <div className="text-[10px] text-muted-foreground lg:order-last lg:text-[11px]">ממשק ניהול</div>
            <div className="text-xs font-semibold text-foreground md:text-[13px] lg:text-[15px] lg:font-bold lg:whitespace-nowrap lg:text-heading">
              מאפיית שני האופים
            </div>
          </div>
        </div>

        <nav className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex xl:gap-1.5">
          {ADMIN_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-lg px-2 py-1.5 text-[13px] font-semibold whitespace-nowrap text-heading no-underline transition-colors hover:bg-primary/5 data-[status=active]:bg-primary/12 data-[status=active]:text-primary xl:px-3 xl:text-[13.5px]"
              activeOptions={{ exact: item.to === "/admin" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-1.5 border-s border-border ps-4 lg:flex xl:ps-5">
          <button
            type="button"
            onClick={() => void viewAsCustomer()}
            className="flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-[13px] xl:px-4 font-bold whitespace-nowrap text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Eye className="size-[15px]" strokeWidth={2.2} />
            צפייה כלקוח
          </button>
          <button
            type="button"
            aria-label="התנתקות"
            title="התנתקות"
            onClick={() => setLogoutOpen(true)}
            className="flex size-9 items-center justify-center rounded-lg text-heading transition-colors hover:bg-primary/5"
          >
            <LogOut className="size-[18px]" strokeWidth={2} />
          </button>
        </div>

        <Link to="/admin" className="flex min-w-0 items-center gap-2 no-underline lg:hidden">
          <img src={logo} alt="לוגו מאפיית שני האופים" className="size-[34px] shrink-0 object-contain md:size-[38px]" />
        </Link>
      </div>
      {children}
      {open ? <AdminSideMenu onClose={() => setOpen(false)} onLogout={() => setLogoutOpen(true)} /> : null}
      <LogoutDialog open={logoutOpen} onClose={() => setLogoutOpen(false)} />
    </header>
  );
}

function AdminSideMenu({ onClose, onLogout }: { onClose: () => void; onLogout: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="סגירת התפריט"
        onClick={onClose}
        className="absolute inset-0 bg-[rgba(32,21,24,0.5)]"
      />
      <nav className="relative me-0 ms-auto flex h-full w-[264px] flex-col bg-canvas p-4 shadow-header">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[15px] font-bold text-heading">ניהול</span>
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
          {ADMIN_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={cn(
                "rounded-xl border border-border bg-card px-3.5 py-3 text-[13.5px] font-semibold text-foreground no-underline",
              )}
              activeProps={{ className: "border-primary bg-primary-soft text-primary" }}
              activeOptions={{ exact: item.to === "/admin" }}
            >
              {item.label}
            </Link>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void viewAsCustomer()}
          className="mt-3 flex items-center gap-1.5 rounded-xl border border-primary bg-card px-3.5 py-3 text-[13.5px] font-semibold text-primary"
        >
          <Eye className="size-4" strokeWidth={2.2} />
          צפייה כלקוח
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onLogout();
          }}
          className="mt-auto rounded-xl border border-border bg-transparent px-3.5 py-3 text-[12.5px] font-semibold text-muted-foreground"
        >
          התנתקות
        </button>
      </nav>
    </div>
  );
}
