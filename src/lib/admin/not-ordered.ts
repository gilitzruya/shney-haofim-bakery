import type { Customer, CustomerContact } from "@/hooks/use-customers";
import type { AdminOrderView, CustomerDay } from "@/hooks/use-orders";
import { isBusinessDay, type CutoffException, type CutoffRule } from "@/lib/admin/cutoff-rules";
import { shiftIso } from "@/lib/admin/dates";
import { cutoffFor, formatCutoff } from "@/lib/cutoff";
import { formatShortDateNumeric, formatWeekday, parseDate } from "@/lib/format";

/** כמה שבועות אחורה בודקים אם לקוח "מזמין בדרך כלל" ביום הזה בשבוע (החלטה 43). */
export const USUAL_WEEKS_BACK = 6;
/** מכמה הזמנות באותו יום בשבוע, בתוך `USUAL_WEEKS_BACK` השבועות, לקוח נחשב "מזמין בדרך כלל". */
export const USUAL_MIN_ORDERS = 2;
/** כמה ימים קדימה מחפשים ימי אספקה שנסגרים יחד (כמו `nextBusinessDayIso`). */
const GROUP_SEARCH_DAYS = 14;

/** יום הסגירה (ISO) של תאריך אספקה — אותו כלל כמו `cutoffFor`, אבל מהכללים והחריגות שהתקבלו
 * במפורש ולא מה-runtime הגלובלי, שמתעדכן רק אחרי הרינדור (כמו `isBusinessDay`). */
function cutoffDayIso(
  deliveryIso: string,
  rules: CutoffRule[],
  exceptions: CutoffException[],
): string {
  const exception = exceptions.find((e) => e.date === deliveryIso);
  if (exception?.open && exception.cutoffDate) return exception.cutoffDate;
  const delivery = parseDate(deliveryIso);
  const offset = rules.find((r) => r.weekday === delivery.getDay())?.offsetDays ?? 1;
  return shiftIso(deliveryIso, -offset);
}

/**
 * ימי האספקה שההזמנות אליהם נסגרות באותו יום כמו `anchor` (יום העסקים הבא) — החלטה 56.
 * למשל שישי וראשון, ששניהם נסגרים בחמישי; או כמה ימים אחרי חג שנסגרים בערב החג. נגזר מכללי
 * הסגירה והחריגות, כך ששינוי במסך שעות הסגירה מעדכן את הקבוצה. ביום רגיל — רק `anchor`.
 */
export function closingTogetherDates(
  anchor: string,
  rules: CutoffRule[],
  exceptions: CutoffException[],
): string[] {
  const cutoffDay = (iso: string) => cutoffDayIso(iso, rules, exceptions);
  const anchorDay = cutoffDay(anchor);
  const dates = [anchor];
  for (let offset = 1; offset < GROUP_SEARCH_DAYS; offset++) {
    const iso = shiftIso(anchor, offset);
    if (!isBusinessDay(iso, parseDate(iso).getDay(), rules, exceptions)) continue;
    if (cutoffDay(iso) === anchorDay) dates.push(iso);
  }
  return dates;
}

/** התאריכים של אותו יום בשבוע ב-`USUAL_WEEKS_BACK` השבועות שלפני כל אחד מ-`dates`. */
export function sameWeekdayHistoryDates(dates: string[]): string[] {
  return dates.flatMap((date) =>
    Array.from({ length: USUAL_WEEKS_BACK }, (_, i) => shiftIso(date, -7 * (i + 1))),
  );
}

export interface MissingDay {
  date: string;
  /** בכמה מהשבועות האחרונים הלקוח הזמין לאותו יום בשבוע. */
  usualCount: number;
  /** הלקוח התחיל הזמנה (טיוטה) לתאריך הזה ולא שלח אותה — הכי חשוב להתקשר אליו. */
  hasOpenDraft: boolean;
}

export interface NotOrderedEntry {
  customer: Customer;
  /** כל הימים בקבוצה שעוד אין לו הזמנה אליהם, לפי סדר התאריכים. */
  missing: MissingDay[];
}

/** המפתח של זוג לקוח-תאריך במפות. */
const dayKey = (customerId: string, date: string) => `${customerId}|${date}`;

/**
 * הלקוחות שחסרה להם הזמנה לפחות לאחד מ-`dates` (החלטות 43, 56). "יש הזמנה" = כל הזמנה שאינה
 * טיוטה/מבוטלת, כולל הזמנה קבועה וירטואלית (`ordered` מ-`useCustomerDaysOrdered` עם
 * `withRecurring`). הזמנה לסניף אחד מספיקה. לקוחות חסומים לא מופיעים.
 */
export function buildNotOrdered({
  customers,
  dates,
  ordered,
  history,
  draftViews,
}: {
  customers: Customer[];
  dates: string[];
  ordered: CustomerDay[];
  /** `useCustomerDaysOrdered(sameWeekdayHistoryDates(dates))` — הזמנות אמיתיות בשבועות האחרונים. */
  history: CustomerDay[];
  draftViews: AdminOrderView[];
}): NotOrderedEntry[] {
  const has = new Set(ordered.map((d) => dayKey(d.customerId, d.date)));
  const drafts = new Set(
    draftViews.flatMap((v) => (v.order.date ? [dayKey(v.order.customerId, v.order.date)] : [])),
  );
  // לפי היום בשבוע: לקוח שמזמין קבוע לראשון נספר רק לראשון.
  const usual = new Map<string, number>();
  for (const d of history) {
    const key = dayKey(d.customerId, String(parseDate(d.date).getDay()));
    usual.set(key, (usual.get(key) ?? 0) + 1);
  }

  return customers
    .filter((c) => !c.blocked)
    .map((customer) => ({
      customer,
      missing: dates
        .filter((date) => !has.has(dayKey(customer.id, date)))
        .map((date) => ({
          date,
          usualCount: usual.get(dayKey(customer.id, String(parseDate(date).getDay()))) ?? 0,
          hasOpenDraft: drafts.has(dayKey(customer.id, date)),
        })),
    }))
    .filter((e) => e.missing.length > 0);
}

/** "מזמינים בדרך כלל": רק הימים החסרים שהלקוח רגיל להזמין אליהם (או שיש לו סל פתוח אליהם). */
export function usualMissing(entry: NotOrderedEntry): MissingDay[] {
  return entry.missing.filter((d) => d.hasOpenDraft || d.usualCount >= USUAL_MIN_ORDERS);
}

/**
 * הרשימה לתצוגה: לכל לקוח — הימים שמוצגים לו בסינון הנוכחי. ממוין: סל פתוח, אחר כך מי שחסרים
 * לו יותר ימים, אחר כך הכי קבועים, ואז לפי שם.
 */
export function listForFilter(
  entries: NotOrderedEntry[],
  filter: "usual" | "all",
): { entry: NotOrderedEntry; days: MissingDay[] }[] {
  const total = (days: MissingDay[]) => days.reduce((sum, d) => sum + d.usualCount, 0);
  const draft = (days: MissingDay[]) => days.some((d) => d.hasOpenDraft);
  return entries
    .map((entry) => ({ entry, days: filter === "usual" ? usualMissing(entry) : entry.missing }))
    .filter((row) => row.days.length > 0)
    .sort(
      (a, b) =>
        Number(draft(b.days)) - Number(draft(a.days)) ||
        b.days.length - a.days.length ||
        total(b.days) - total(a.days) ||
        a.entry.customer.name.localeCompare(b.entry.customer.name, "he"),
    );
}

/** "שישי" (בלי "יום"). */
export function weekdayName(date: string): string {
  return formatWeekday(date).replace(/^יום /, "");
}

/** "לשישי 25.12 ולראשון 27.12" / "לשישי, לראשון ולשני" — כותרת הכרטיס. */
export function datesPhrase(dates: string[]): string {
  return joinHebrew(
    dates.map((d) => `${weekdayName(d)} ${formatShortDateNumeric(d)}`),
    "ל",
  );
}

/** מחבר "א, ב וג", עם תחילית לכל פריט ("ל"). */
function joinHebrew(items: string[], prefix: string): string {
  const parts = items.map((i) => `${prefix}${i}`);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} ו${parts[parts.length - 1] ?? ""}`;
}

/** מבין `dates`, התאריך שמועד הסגירה שלו הוא הקרוב שעוד לא עבר — או undefined אם כולם נסגרו.
 * למשל חמישי נסגר ב-12:00 ושני ב-18:00: ב-15:00 עדיין אפשר להזמין לשני. */
export function nextOpenCutoffDate(dates: string[], now: Date): string | undefined {
  return dates
    .filter((d) => cutoffFor(d).getTime() > now.getTime())
    .sort((a, b) => cutoffFor(a).getTime() - cutoffFor(b).getTime())[0];
}

/** אנשי הקשר שאפשר לחייג או לשלוח אליהם (יש טלפון), הראשי ראשון. */
export function reachableContacts(customer: Customer): CustomerContact[] {
  return customer.contacts.filter((c): c is CustomerContact & { phone: string } => !!c.phone);
}

/** הודעת התזכורת המוכנה בוואטסאפ — רק לימים שחסרים ללקוח. אפשר לערוך אותה בחלון לפני השליחה. */
export function reminderMessage({
  name,
  dates,
  now,
  appUrl,
}: {
  name: string;
  dates: string[];
  now: Date;
  appUrl: string;
}): string {
  const open = nextOpenCutoffDate(dates, now);
  return [
    `שלום ${name}`.trim() + ",",
    "תזכורת ממאפיית שני האופים 🥖",
    `עוד לא קיבלנו מכם הזמנה ${joinHebrew(
      dates.map((d) => `${formatWeekday(d)} ${formatShortDateNumeric(d)}`),
      "ל",
    )}.`,
    open
      ? `ההזמנות נסגרות ב${formatCutoff(open)}.`
      : "שעת הסגירה כבר עברה — אם תרצו להזמין, דברו איתנו.",
    "",
    `להזמנה באפליקציה: ${appUrl}`,
  ].join("\n");
}
