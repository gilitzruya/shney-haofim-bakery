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
 * הסיסמה של משתמש ההדגמה: HMAC של מפתח ה-service_role. קבועה, לא נשמרת בשום מקום, ואי אפשר
 * לחשב אותה בלי המפתח — שקיים רק בשרת. Web Crypto (גלובלי ב-Node) ולא node:crypto, כדי שהקובץ
 * לא ימשוך מודול של Node לצד הלקוח.
 */
async function demoPassword(): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode("bakery-demo-user"));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * מחבר את המנהל כ"לקוח הדגמה" בלי SMS, ומחזיר את הסשן לדפדפן (`src/lib/demo/demo-mode.ts`).
 * רק מנהל מחובר יכול לקרוא לה, והיא מחברת אך ורק את לקוח ההדגמה — אין לה פרמטרים.
 *
 * משתמש ההדגמה הוא משתמש לקוח אמיתי (`app_users` עם role=customer), כך שמסכי הלקוח עובדים
 * עליו דרך אותה RLS כמו על כל לקוח. הוא נוצר בכניסה הראשונה.
 *
 * הסיסמה קבועה ומחושבת בשרת (`demoPassword`), ולא מתחלפת בכל כניסה: שינוי סיסמה מנתק את כל
 * הסשנים הפתוחים של המשתמש, כך שמנהל שני שנכנס להדגמה היה זורק את הראשון לדף הכניסה
 * (נבדק 2026-12-14). כל כניסה היא sign-in נפרד עם סשן משלו, ושני מנהלים עובדים במקביל.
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

  const password = await demoPassword();

  const { data: appUser, error: appUserError } = await admin
    .from("app_users")
    .select("user_id")
    .eq("customer_id", demoCustomer.id)
    .maybeSingle();
  if (appUserError) throw appUserError;

  if (!appUser) {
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

  let { data, error } = await anon.auth.signInWithPassword({ phone: DEMO_PHONE, password });
  if (error && appUser) {
    // משתמש הדגמה מלפני הסיסמה הקבועה (הייתה לו סיסמה אקראית) — מעדכנים פעם אחת ונכנסים שוב.
    const { error: updateError } = await admin.auth.admin.updateUserById(appUser.user_id, {
      password,
    });
    if (updateError) throw updateError;
    ({ data, error } = await anon.auth.signInWithPassword({ phone: DEMO_PHONE, password }));
  }
  if (error) throw error;
  const session = data.session;
  if (!session) throw new Error("הכניסה ללקוח ההדגמה נכשלה");

  return { accessToken: session.access_token, refreshToken: session.refresh_token };
});
