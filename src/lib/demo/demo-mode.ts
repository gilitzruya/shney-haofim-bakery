import { supabase } from "@/lib/api/client";

/**
 * הסשן של המנהל נשמר בצד בזמן מצב ההדגמה, כדי ש"חזרה לניהול" לא תדרוש SMS (החלטה 45).
 * זה הסשן של Supabase Auth עצמו (אותם טוקנים שכבר יושבים בעוגיות), לא נתוני עסק.
 * localStorage ולא sessionStorage — כדי שגם אחרי סגירת החלון החזרה תעבוד.
 */
const ADMIN_SESSION_KEY = "bakery-admin-session";

interface SavedSession {
  accessToken: string;
  refreshToken: string;
}

function readSavedAdminSession(): SavedSession | null {
  const raw = window.localStorage.getItem(ADMIN_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      "accessToken" in parsed &&
      "refreshToken" in parsed &&
      typeof parsed.accessToken === "string" &&
      typeof parsed.refreshToken === "string"
    ) {
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
    }
  } catch {
    // ערך פגום — מתנהגים כאילו אין סשן שמור
  }
  return null;
}

/** בהתנתקות (מהניהול או מתוך ההדגמה) — שלא יישארו טוקנים של מנהל בדפדפן. */
export function forgetSavedAdminSession(): void {
  window.localStorage.removeItem(ADMIN_SESSION_KEY);
}

/** מהניהול לממשק הלקוח, בתור לקוח ההדגמה. טעינה מלאה של הדף — שלא יישאר בזיכרון שום נתון
 * של המנהל (cache של TanStack Query) בתוך מסכי הלקוח. */
export async function startDemo(): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("לא מחובר");

  // ייבוא דינמי: מודול שנטען בכל מסך לא מייבא פונקציית שרת באופן סטטי — אחרת ה-build של
  // השרת יכול לשים את createSsrRpc בחלק משותף וליצור מעגל ייבוא (ראו demo-frame.tsx).
  const { enterDemoMode } = await import("@/lib/demo/demo-server");
  const demo = await enterDemoMode();

  window.localStorage.setItem(
    ADMIN_SESSION_KEY,
    JSON.stringify({ accessToken: session.access_token, refreshToken: session.refresh_token }),
  );
  const { error } = await supabase.auth.setSession({
    access_token: demo.accessToken,
    refresh_token: demo.refreshToken,
  });
  if (error) {
    window.localStorage.removeItem(ADMIN_SESSION_KEY);
    throw error;
  }
  window.location.href = "/catalog";
}

/** חזרה לניהול עם הסשן ששמרנו. אם הוא כבר לא תקף (או לא נשמר) — התחברות רגילה. */
export async function exitDemo(): Promise<void> {
  const saved = readSavedAdminSession();
  window.localStorage.removeItem(ADMIN_SESSION_KEY);

  if (saved) {
    const { error } = await supabase.auth.setSession({
      access_token: saved.accessToken,
      refresh_token: saved.refreshToken,
    });
    if (!error) {
      window.location.href = "/admin";
      return;
    }
  }

  await supabase.auth.signOut({ scope: "local" });
  window.location.href = "/login";
}
