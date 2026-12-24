import { createSupabaseServerClient, refreshIfAccessTokenExpired } from "@/lib/api/server-client";

/**
 * בדיקת "המבקש הוא מנהל" לפני פעולה עם service_role. מיובא רק מתוך גוף של `createServerFn`
 * (handler), כך שהקומפיילר משמיט אותו מה-bundle של הדפדפן.
 */
export async function requireAdminCaller(): Promise<void> {
  const supabase = createSupabaseServerClient();
  await refreshIfAccessTokenExpired(supabase);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("לא מחובר");

  const { data: appUser } = await supabase
    .from("app_users")
    .select("role")
    .eq("user_id", user.id)
    .single();
  if (appUser?.role !== "admin") throw new Error("פעולה זו זמינה לניהול בלבד");
}
