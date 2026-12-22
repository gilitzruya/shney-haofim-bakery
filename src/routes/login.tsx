import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import logo from "@/assets/bakery-logo.png";
import { AppShell, Section } from "@/components/app/app-shell";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { FormField, TextInput } from "@/components/app/form-controls";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { supabase } from "@/lib/api/client";
import { toE164 } from "@/lib/phone";

interface LoginSearch {
  redirect?: string;
  error?: "no-access";
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => {
    const result: LoginSearch = {};
    if (typeof search["redirect"] === "string" && search["redirect"].startsWith("/")) {
      result.redirect = search["redirect"];
    }
    if (search["error"] === "no-access") {
      result.error = "no-access";
    }
    return result;
  },
  head: () => ({
    meta: [{ title: "כניסה — מאפיית שני האופים" }],
  }),
  component: LoginPage,
});

/** כמה זמן אחרי ניסיון שליחה הכפתור נעול. ב-22.12 לקוח שקיבל שגיאת SMS לחץ 5 פעמים תוך 11
 * שניות, ו-Twilio חסם בגלל "יותר מדי ניסיונות" (60203) מעל החסימה שכבר הייתה. */
const SEND_COOLDOWN_SECONDS = 60;

/** הודעה לכשל בשליחת הקוד. Supabase מחזיר `sms_send_failed` לכל כשל של Twilio, וקוד השגיאה
 * של Twilio מופיע רק בטקסט: 60410 = חסימה זמנית של Fraud Guard (ניסיון חוזר לא יעזור), 60203 =
 * יותר מדי שליחות לאותו מספר בעשר דקות. */
function sendCodeErrorMessage(error: { code?: string | undefined; message: string }): string {
  if (error.code === "otp_disabled") return "המספר הזה לא רשום במערכת — פנו למאפייה.";
  if (error.message.includes("60410")) {
    return "ספק ה-SMS חסם זמנית את המספר הזה, ולכן הקוד לא נשלח. ניסיון חוזר לא יעזור כרגע — פנו למאפייה.";
  }
  if (error.message.includes("60203")) {
    return "נשלחו יותר מדי קודים למספר הזה. נסו שוב בעוד 10 דקות, או פנו למאפייה.";
  }
  if (error.code === "sms_send_failed" || error.code === "over_sms_send_rate_limit") {
    return "לא הצלחנו לשלוח SMS כרגע — נסו שוב בעוד כמה דקות או פנו למאפייה.";
  }
  return "שליחת הקוד נכשלה — נסו שוב בעוד כמה דקות.";
}

function LoginPage() {
  const search = Route.useSearch();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  /** שניות עד שאפשר לשלוח קוד שוב (0 = אפשר). */
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (search.error === "no-access") {
      toast.error("המספר הזה מחובר אך לא מקושר להרשאות במערכת — פנו למאפייה.");
    }
  }, [search.error]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const sendCode = async () => {
    if (cooldown > 0 || loading) return;
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 9) {
      toast.error("מספר הטלפון לא תקין");
      return;
    }
    setLoading(true);
    // shouldCreateUser: false — אין הרשמה עצמית באפליקציה הזו בכלל (גישה תמיד ניתנת
    // מראש ע"י מנהל, ראו grantContactAccess/בוטסטראפ מנהלים). בלי זה, Supabase שולח קוד
    // SMS אמיתי ויוצר חשבון לכל מספר שמישהו יקליד כאן, גם אם הוא לא קשור למאפייה בכלל.
    const { error } = await supabase.auth.signInWithOtp({
      phone: toE164(phone),
      options: { shouldCreateUser: false },
    });
    setLoading(false);
    // מספר לא רשום — בלי נעילה, כדי שאפשר יהיה לתקן ספרה ולשלוח מיד. כל ניסיון אחר הגיע ל-Twilio.
    if (error?.code !== "otp_disabled") setCooldown(SEND_COOLDOWN_SECONDS);
    if (error) {
      // מבחינים בין "המספר לא רשום" (otp_disabled, בגלל shouldCreateUser: false) לבין כשל
      // בשליחת ה-SMS עצמו. הודעה אחידה גרמה למנהל לחשוב שהמספר שלו נמחק כש-Twilio בעצם חסם
      // אותו זמנית.
      toast.error(sendCodeErrorMessage(error), { duration: 10000 });
      return;
    }
    setStep("otp");
    toast.success("קוד אימות נשלח ב-SMS");
  };

  const verifyCode = async () => {
    if (otp.length !== 6) return;
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({
      phone: toE164(phone),
      token: otp,
      type: "sms",
    });
    if (error) {
      setLoading(false);
      setOtp("");
      toast.error("קוד שגוי — נסו שוב.");
      return;
    }
    window.location.href = search.redirect ?? "/";
  };

  return (
    <AppShell>
      <Section className="flex flex-1 flex-col items-center justify-center gap-6 py-10">
        <div className="flex flex-col items-center gap-2 text-center">
          <img src={logo} alt="לוגו מאפיית שני האופים" className="size-16 object-contain" />
          <div className="text-lg font-bold text-heading">מאפיית שני האופים</div>
          <div className="text-[12.5px] text-muted-foreground">מערכת הזמנות סיטונאיות</div>
        </div>

        <Card className="w-full max-w-[380px]">
          {step === "phone" ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void sendCode();
              }}
            >
              <FormField label="מספר טלפון" hint="נשלח אליכם קוד אימות ב-SMS">
                <TextInput
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  inputMode="tel"
                  dir="ltr"
                  className="text-center"
                  placeholder="050-0000000"
                  autoFocus
                />
              </FormField>
              <Button
                type="submit"
                loading={loading}
                disabled={cooldown > 0}
                className="w-full justify-center"
              >
                {cooldown > 0 ? `אפשר לשלוח שוב בעוד ${cooldown} שניות` : "שליחת קוד"}
              </Button>
            </form>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void verifyCode();
              }}
            >
              <FormField label="קוד האימות שנשלח אליכם" hint={phone}>
                <InputOTP maxLength={6} value={otp} onChange={setOtp} containerClassName="justify-center">
                  <InputOTPGroup dir="ltr">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <InputOTPSlot key={i} index={i} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </FormField>
              <Button type="submit" loading={loading} disabled={otp.length !== 6} className="w-full justify-center">
                אימות
              </Button>
              <div className="flex justify-between text-[12.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setStep("phone");
                    setOtp("");
                  }}
                  className="text-muted-foreground"
                >
                  שינוי מספר
                </button>
                <button
                  type="button"
                  onClick={() => void sendCode()}
                  disabled={cooldown > 0}
                  className="text-primary disabled:text-muted-foreground"
                >
                  {cooldown > 0 ? `שליחה חוזרת בעוד ${cooldown}` : "שליחה חוזרת"}
                </button>
              </div>
            </form>
          )}
        </Card>
      </Section>
    </AppShell>
  );
}
