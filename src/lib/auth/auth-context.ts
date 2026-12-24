import { createServerFn } from "@tanstack/react-start";

import {
  createSupabaseServerClient,
  reaffirmAuthCookies,
  refreshIfAccessTokenExpired,
} from "@/lib/api/server-client";

export interface AuthContext {
  userId: string;
  phone: string | undefined;
  role: "customer" | "admin";
  customerId: string | null;
  /** לקוח ההדגמה של "צפייה כלקוח" (החלטה 45) — מציג את פס ההדגמה. */
  isDemo: boolean;
}

export type AuthResult =
  | { status: "unauthenticated" }
  /** A valid Supabase Auth session with no matching `app_users` row — never granted a role. */
  | { status: "no-access" }
  | ({ status: "ok" } & AuthContext);

/**
 * Resolves the current request's session (via cookies) into a role + customer_id.
 * Uses `getUser()`, not `getSession()`, so the session is revalidated against the Auth
 * server rather than trusting a locally-read JWT.
 *
 * רץ בכל טעינה ובכל מעבר מסך, ולכן גם מחזק כאן את עוגיות הסשן מהשרת (`reaffirmAuthCookies`).
 * אם `getUser` רענן עכשיו את הטוקן, ה-client כבר כתב עוגיות חדשות, ואסור לדרוס אותן בעוגיות
 * הישנות שהגיעו בבקשה.
 */
export const getAuthContext = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthResult> => {
    let cookiesWritten = false;
    const supabase = createSupabaseServerClient({
      onCookiesWritten: () => {
        cookiesWritten = true;
      },
    });

    await refreshIfAccessTokenExpired(supabase);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { status: "unauthenticated" };

    const { data: appUser } = await supabase
      .from("app_users")
      .select("role, customer_id, customers(is_demo)")
      .eq("user_id", user.id)
      .single();
    if (!appUser) return { status: "no-access" };

    if (!cookiesWritten) reaffirmAuthCookies();

    return {
      status: "ok",
      userId: user.id,
      phone: user.phone,
      role: appUser.role,
      customerId: appUser.customer_id,
      isDemo: appUser.customers?.is_demo ?? false,
    };
  },
);
