import { useQueryClient } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Modal } from "@/components/app/modal";
import { supabase } from "@/lib/api/client";
import { exitDemo } from "@/lib/demo/demo-mode";

/** פס מצב ההדגמה (החלטה 45) — בראש הכותרת הדביקה של מסכי הלקוח, כך שהוא נשאר גלוי בגלילה.
 * כתום כהה, מחוץ לצבעוניות הרגילה, כדי שאי אפשר יהיה להתבלבל עם עבודה אמיתית. הכותרת במרכז המסך:
 * בדסקטופ ב-grid של שלוש עמודות (שתי הצדדיות שוות), כך שרוחב הכפתורים לא מזיז אותה; בטלפון
 * ובטאבלט הכפתורים יורדים לשורה מתחתיה. מוצג רק כשהמשתמש המחובר הוא לקוח ההדגמה. */
export function DemoBar() {
  const { auth } = useRouteContext({ from: "__root__" });
  const queryClient = useQueryClient();
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [leaving, setLeaving] = useState(false);

  if (!auth?.isDemo) return null;

  async function reset() {
    setResetting(true);
    const { error } = await supabase.rpc("rpc_reset_demo");
    setResetting(false);
    if (error) {
      toast.error("האיפוס נכשל");
      return;
    }
    setResetOpen(false);
    await queryClient.invalidateQueries();
    toast.success("ההדגמה אופסה — אין הזמנות");
  }

  async function leave() {
    setLeaving(true);
    try {
      await exitDemo();
    } catch {
      setLeaving(false);
      toast.error("החזרה לניהול נכשלה");
    }
  }

  return (
    <div className="bg-demo text-demo-foreground">
      <div className="flex w-full flex-col items-center gap-2 px-3.5 py-2.5 md:px-5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:px-8 lg:py-3">
        <div className="hidden lg:block" />
        <div className="min-w-0 text-center">
          <div className="flex items-center justify-center gap-2 text-[18px] leading-tight font-extrabold md:text-[21px] lg:text-[24px]">
            <TriangleAlert className="size-5 shrink-0 md:size-6 lg:size-7" strokeWidth={2.4} aria-hidden />
            מצב הדגמה – תצוגת לקוח
          </div>
          <div className="mt-1 text-[11.5px] leading-snug font-medium md:text-[13px] lg:text-[14px]">
            הזמנות במצב זה הן לצורכי הדגמה בלבד ואינן נכללות בדוחות ובהפקת מסמכים.
          </div>
        </div>
        <div className="flex items-center gap-2 lg:justify-self-end">
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="rounded-lg border border-demo-foreground bg-transparent px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap md:text-[13px]"
          >
            איפוס
          </button>
          <button
            type="button"
            disabled={leaving}
            onClick={() => void leave()}
            className="rounded-lg border border-demo-foreground bg-demo-foreground px-3.5 py-1.5 text-[12px] font-bold whitespace-nowrap text-demo disabled:opacity-60 md:px-4 md:text-[13px]"
          >
            חזרה לממשק הניהול
          </button>
        </div>
      </div>
      <Modal
        open={resetOpen}
        title="איפוס ההדגמה"
        description="כל ההזמנות וההזמנות הקבועות של לקוח ההדגמה יימחקו, ואפשר יהיה להתחיל מאפס. הזמנות של לקוחות אמיתיים לא מושפעות."
        confirmLabel="איפוס"
        destructive
        loading={resetting}
        onConfirm={() => void reset()}
        onClose={() => setResetOpen(false)}
      />
    </div>
  );
}

/** מסגרת כתומה עבה סביב כל המסך במצב הדגמה (החלטה 45). `fixed` — גלויה בגלילה, לא תופסת מקום
 * ולא חוסמת לחיצות (`pointer-events-none`), ולא יוצרת גלילה אופקית. */
export function DemoFrame() {
  const { auth } = useRouteContext({ from: "__root__" });
  if (!auth?.isDemo) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[120] border-4 border-demo-border md:border-[5px] lg:border-[6px] print:hidden"
    />
  );
}
