import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/supabase/database.types";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — check .env.local.");
}

/** תשובות Auth שמחזירות סשן חדש: כניסה בקוד (`/verify`) וריענון (`/token`). */
const SESSION_RESPONSE_PATH = /\/auth\/v1\/(token|verify)(\?|$)/;

/**
 * מועד התפוגה של הסשן לפי שעון המכשיר, לא לפי שעון השרת. השרת מחזיר `expires_at` לפי השעון
 * שלו, וה-client משווה אותו ל-`Date.now()` של המכשיר: מכשיר שהשעון שלו מקדים בשעה ומעלה
 * "רואה" סשן שפג, ומרענן כל 30 שניות בכל לשונית. ב-24.12 המחשב במאפייה הגיע כך למגבלת
 * הריענונים של Supabase (429), ובעל המאפייה נותק ונדרש לקוד SMS שלוש פעמים ברבע שעה.
 * בלי `expires_at` ה-client מחשב אותו בעצמו: `Date.now()` + `expires_in` (שעה), כך שההשוואה
 * תמיד באותו שעון. הלקוחות משנים את שעון המחשב בכוונה, ולכן לא מבקשים מהם לתקן אותו.
 * השרת לא סומך על השדה הזה — ראו `refreshIfAccessTokenExpired` ב-`server-client.ts`.
 */
async function fetchWithDeviceClockExpiry(
  input: RequestInfo | URL,
  init?: RequestInit | undefined,
): Promise<Response> {
  const response = await fetch(input, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!response.ok || !SESSION_RESPONSE_PATH.test(url)) return response;

  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    !("expires_at" in body) ||
    !("expires_in" in body)
  ) {
    return response;
  }
  const { expires_at: _serverExpiresAt, ...withoutExpiresAt } = body;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(JSON.stringify(withoutExpiresAt), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Only the publishable/anon key is ever used here — this file is bundled to the
// browser. The service_role key must never be imported outside server-only code.
//
// `createBrowserClient` (not the plain `createClient`) stores the session in cookies
// instead of localStorage, so the SSR request on the next navigation can read it via
// `src/lib/api/server-client.ts` — required for route guards to see auth state before
// any component renders.
export const supabase = createBrowserClient<Database>(supabaseUrl, supabaseAnonKey, {
  global: { fetch: fetchWithDeviceClockExpiry },
});
