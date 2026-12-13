import type { Customer, CustomerContact } from "@/hooks/use-customers";
import type { AdminOrderView } from "@/hooks/use-orders";
import { shiftIso } from "@/lib/admin/dates";
import { formatCutoff } from "@/lib/cutoff";
import { formatShortDateNumeric, formatWeekday } from "@/lib/format";

/** כמה שבועות אחורה בודקים אם לקוח "מזמין בדרך כלל" ביום הזה בשבוע (החלטה 43). */
export const USUAL_WEEKS_BACK = 6;
/** מכמה הזמנות באותו יום בשבוע, בתוך `USUAL_WEEKS_BACK` השבועות, לקוח נחשב "מזמין בדרך כלל". */
export const USUAL_MIN_ORDERS = 2;

/** התאריכים של אותו יום בשבוע ב-`USUAL_WEEKS_BACK` השבועות שלפני `date`. */
export function sameWeekdayHistoryDates(date: string): string[] {
  return Array.from({ length: USUAL_WEEKS_BACK }, (_, i) => shiftIso(date, -7 * (i + 1)));
}

export interface NotOrderedEntry {
  customer: Customer;
  /** בכמה מהשבועות האחרונים הלקוח הזמין לאותו יום בשבוע. */
  usualCount: number;
  /** הלקוח התחיל הזמנה (טיוטה) לתאריך הזה ולא שלח אותה — הכי חשוב להתקשר אליו. */
  hasOpenDraft: boolean;
}

/**
 * הלקוחות שעוד אין להם הזמנה לתאריך (החלטה 43). "יש הזמנה" = כל הזמנה שאינה טיוטה/מבוטלת,
 * כולל הזמנה קבועה וירטואלית — `dayViews` מגיע מ-`useAdminOrdersForDateWithRecurring`, אותו מקור
 * כמו שאר דף הבית. לקוחות חסומים לא מופיעים. ממוין: סל פתוח, אחר כך הכי קבועים, אחר כך לפי שם.
 */
export function buildNotOrdered({
  customers,
  dayViews,
  historyCustomerIds,
  draftViews,
  date,
}: {
  customers: Customer[];
  dayViews: AdminOrderView[];
  /** מ-`useCustomerIdsOrderedOn(sameWeekdayHistoryDates(date))`: customer_id אחד לכל יום שבו הלקוח הזמין. */
  historyCustomerIds: string[];
  draftViews: AdminOrderView[];
  date: string;
}): NotOrderedEntry[] {
  const ordered = new Set(dayViews.map((v) => v.order.customerId));
  const withDraft = new Set(
    draftViews.filter((v) => v.order.date === date).map((v) => v.order.customerId),
  );

  // לקוח עם כמה הזמנות באותו יום (סניפים) כבר נספר פעם אחת לאותו יום ב-hook.
  const usual = new Map<string, number>();
  for (const id of historyCustomerIds) usual.set(id, (usual.get(id) ?? 0) + 1);

  return customers
    .filter((c) => !c.blocked && !ordered.has(c.id))
    .map((customer) => ({
      customer,
      usualCount: usual.get(customer.id) ?? 0,
      hasOpenDraft: withDraft.has(customer.id),
    }))
    .sort(
      (a, b) =>
        Number(b.hasOpenDraft) - Number(a.hasOpenDraft) ||
        b.usualCount - a.usualCount ||
        a.customer.name.localeCompare(b.customer.name, "he"),
    );
}

/** ברירת המחדל של הרשימה: מי שמזמין בדרך כלל ביום הזה, או שיש לו סל פתוח. */
export function isUsualEntry(entry: NotOrderedEntry): boolean {
  return entry.hasOpenDraft || entry.usualCount >= USUAL_MIN_ORDERS;
}

/** אנשי הקשר שאפשר לחייג או לשלוח אליהם (יש טלפון), הראשי ראשון. */
export function reachableContacts(customer: Customer): CustomerContact[] {
  return customer.contacts.filter((c): c is CustomerContact & { phone: string } => !!c.phone);
}

/** הודעת התזכורת המוכנה בוואטסאפ — אפשר לערוך אותה בחלון לפני השליחה. */
export function reminderMessage({
  name,
  date,
  cutoffPassed,
  appUrl,
}: {
  name: string;
  date: string;
  cutoffPassed: boolean;
  appUrl: string;
}): string {
  return [
    `שלום ${name}`.trim() + ",",
    "תזכורת ממאפיית שני האופים 🥖",
    `עוד לא קיבלנו מכם הזמנה ל${formatWeekday(date)} ${formatShortDateNumeric(date)}.`,
    cutoffPassed
      ? "שעת הסגירה כבר עברה — אם תרצו להזמין, דברו איתנו."
      : `ההזמנות נסגרות ב${formatCutoff(date)}.`,
    "",
    `להזמנה באפליקציה: ${appUrl}`,
  ].join("\n");
}
