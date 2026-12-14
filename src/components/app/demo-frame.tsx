import { useRouteContext } from "@tanstack/react-router";

/** מסגרת כתומה עבה סביב כל המסך במצב הדגמה (החלטה 45). `fixed` — גלויה בגלילה, לא תופסת מקום
 * ולא חוסמת לחיצות (`pointer-events-none`), ולא יוצרת גלילה אופקית.
 *
 * קובץ נפרד מ-`demo-bar.tsx` בכוונה: `__root.tsx` מייבא אותו, ואסור שיגרור איתו את
 * `demo-mode.ts` (פונקציית שרת) — ב-build של הייצור זה יצר מעגל בין חלקי השרת והפיל את
 * כל האתר (createSsrRpc is not a function, 2026-12-14). */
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
