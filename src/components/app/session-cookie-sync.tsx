import { useEffect } from "react";

import { supabase } from "@/lib/api/client";

/**
 * אחרי כל סשן חדש שהדפדפן כתב (כניסה בקוד, ריענון אוטומטי של הטוקן, כניסה/יציאה ממצב הדגמה)
 * מבקש מהשרת לכתוב את עוגיות הסשן מחדש ב-`Set-Cookie` — ראו `reaffirmAuthCookies`.
 * בלי זה Safari באייפון מוחק את הסשן, והלקוח נדרש לקוד SMS בכל כניסה.
 */
export function SessionCookieSync() {
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "TOKEN_REFRESHED") return;
      // לא בתוך ה-callback עצמו: Supabase מחזיק נעילה בזמן ההתראה. ייבוא דינמי — מודול שנטען
      // בכל מסך לא מייבא פונקציית שרת באופן סטטי (מעגל ייבוא בשרת, ראו startDemo ב-demo-mode.ts).
      setTimeout(() => {
        void import("@/lib/auth/session-cookies")
          .then(({ reaffirmSessionCookies }) => reaffirmSessionCookies())
          .catch(() => {
            // בלי רשת — הטעינה או מעבר המסך הבא יחזקו את העוגיות דרך getAuthContext.
          });
      }, 0);
    });
    return () => subscription.unsubscribe();
  }, []);

  return null;
}
