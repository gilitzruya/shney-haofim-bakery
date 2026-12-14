import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";

import { createSupabaseAdminClient } from "@/lib/api/admin-client";
import { requireAdminCaller } from "@/lib/auth/require-admin";
import type { Database } from "@/lib/supabase/database.types";

/**
 * הטלפון של משתמש ההדגמה — קבוע בשרת, לא מגיע מהדפדפן (החלטה 45). מספר שלא קיים בישראל
 * (0 אחרי קידומת המדינה), כך שאף אחד לא יכול לקבל אליו SMS ולהיכנס בעצמו כלקוח ההדגמה.
 * GoTrue שומר טלפונים בלי "+".
 */
const DEMO_PHONE = "+972000000000";

/**
 * מחבר את המנהל כ"לקוח הדגמה" בלי SMS, ומחזיר את הסשן לדפדפן (`src/lib/demo/demo-mode.ts`).
 * רק מנהל מחובר יכול לקרוא לה, והיא מחברת אך ורק את לקוח ההדגמה — אין לה פרמטרים.
 *
 * משתמש ההדגמה הוא משתמש לקוח אמיתי (`app_users` עם role=customer), כך שמסכי הלקוח עובדים
 * עליו דרך אותה RLS כמו על כל לקוח. הוא נוצר בכניסה הראשונה. בכל כניסה מוגדרת לו סיסמה
 * אקראית חדשה שלא נשמרת בשום מקום, ונכנסים איתה מייד.
 */
export const enterDemoMode = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdminCaller();
  const admin = createSupabaseAdminClient();

  const { data: demoCustomer, error: customerError } = await admin
    .from("customers")
    .select("id")
    .eq("is_demo", true)
    .single();
  if (customerError) throw new Error("לקוח ההדגמה לא נמצא");

  const password = `${crypto.randomUUID()}${crypto.randomUUID()}`;

  const { data: appUser, error: appUserError } = await admin
    .from("app_users")
    .select("user_id")
    .eq("customer_id", demoCustomer.id)
    .maybeSingle();
  if (appUserError) throw appUserError;

  if (appUser) {
    const { error } = await admin.auth.admin.updateUserById(appUser.user_id, { password });
    if (error) throw error;
  } else {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      phone: DEMO_PHONE,
      phone_confirm: true,
      password,
    });
    if (createError) throw createError;

    const { error: insertError } = await admin.from("app_users").insert({
      user_id: created.user.id,
      phone: DEMO_PHONE,
      role: "customer",
      customer_id: demoCustomer.id,
    });
    if (insertError) throw insertError;
  }

  // לקוח נפרד בלי עוגיות — הסשן החדש לא נכתב לבקשה הנוכחית (של המנהל), אלא חוזר לדפדפן.
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey)
    throw new Error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY");
  const anon = createClient<Database>(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await anon.auth.signInWithPassword({ phone: DEMO_PHONE, password });
  if (error) throw error;

  return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
});
