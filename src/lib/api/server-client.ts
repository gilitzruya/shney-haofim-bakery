import { DEFAULT_COOKIE_OPTIONS, createServerClient } from "@supabase/ssr";
import { getCookies, setCookie } from "@tanstack/react-start/server";

import type { Database } from "@/lib/supabase/database.types";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Only the publishable/anon key — RLS still applies to every query made with this
 * client. Must only be called from server-only code (inside a `createServerFn`
 * handler), never imported by a component, since it reads the current request's
 * cookies via `@tanstack/react-start/server`.
 *
 * `onCookiesWritten` fires when the client writes the session cookies itself (e.g. it
 * refreshed an expired token), so the caller knows not to `reaffirmAuthCookies()`
 * over them with the stale values from the request.
 */
export function createSupabaseServerClient(options?: {
  onCookiesWritten?: (() => void) | undefined;
}) {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — check .env.local.");
  }

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return Object.entries(getCookies()).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        options?.onCookiesWritten?.();
        for (const { name, value, options: cookieOptions } of cookiesToSet) {
          setCookie(name, value, cookieOptions);
        }
      },
    },
  });
}

/** כמו `EXPIRY_MARGIN_MS` של Supabase: מרעננים כשנשארה פחות מדקה וחצי. */
const ACCESS_TOKEN_EXPIRY_MARGIN_MS = 90 * 1000;

/** `exp` של ה-JWT (שניות), או null אם הטוקן לא תקין. */
function accessTokenExpiresAt(accessToken: string): number | null {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof claims !== "object" || claims === null || !("exp" in claims)) return null;
    return typeof claims.exp === "number" ? claims.exp : null;
  } catch {
    return null;
  }
}

/**
 * לפני `getUser()`: מרענן את הסשן אם ה-access token פג לפי שעון השרת. ה-client בודק תפוגה לפי
 * `expires_at` שבעוגייה, והדפדפן כותב אותו לפי שעון המכשיר (`fetchWithDeviceClockExpiry`
 * ב-`client.ts`). במכשיר שהשעון שלו מקדים, השרת היה רואה סשן "בתוקף" עם טוקן שכבר פג,
 * ו-`getUser` היה נכשל — והלקוח היה מגיע למסך הכניסה. ה-`exp` שבטוקן עצמו הוא תמיד של השרת.
 */
export async function refreshIfAccessTokenExpired(
  supabase: ReturnType<typeof createSupabaseServerClient>,
): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return;
  const expiresAt = accessTokenExpiresAt(session.access_token);
  if (expiresAt === null || expiresAt * 1000 - Date.now() > ACCESS_TOKEN_EXPIRY_MARGIN_MS) return;
  await supabase.auth.refreshSession();
}

/** Supabase session cookies: `sb-<project>-auth-token`, plus `.0`, `.1`… chunks for a large session. */
const AUTH_COOKIE_NAME = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Re-sends the session cookies this request carried as server `Set-Cookie` headers —
 * same values, same `@supabase/ssr` defaults. The browser client writes them through
 * `document.cookie`, and Safari on iPhone restricts script-written cookies: iPhone
 * customers had to enter an SMS code on every visit and their sessions were almost
 * never refreshed (2026-12-22). A cookie set by the server is not subject to that limit.
 */
export function reaffirmAuthCookies(): void {
  for (const [name, value] of Object.entries(getCookies())) {
    if (value && AUTH_COOKIE_NAME.test(name)) setCookie(name, value, DEFAULT_COOKIE_OPTIONS);
  }
}
