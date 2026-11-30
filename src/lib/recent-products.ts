import type { Order } from "@/hooks/use-orders";
import { isoFromToday } from "@/lib/admin/dates";

/** לפי ימים ולא לפי מספר הזמנות (PRD החלטה 27): לקוח 1123 מזמין פעמיים ביום (סבב ראשון + שני)
 * — 5 הזמנות הן רק יומיים וחצי. 14 יום = שני ימי שישי. */
export const RECENT_DAYS_FOR_SUGGESTIONS = 14;

/**
 * מוצרים מהזמנות הלקוח ב-14 הימים האחרונים (בלי טיוטות, בלי מבוטלות, בלי ההזמנה הנוכחית), מהחדשה
 * לישנה, בלי כפילויות. לקוח ששכפל הזמנה והוריד ממנה מוצר בפעם הקודמת — המוצר לא היה בשכפול
 * הבא; כך הוא מופיע מתחת להזמנה בכמות 0 ולא צריך לחפש אותו שוב בקטלוג. שורה בכמות 0 לא נשמרת
 * ב-DB (order_lines.qty > 0), אז אין לזה השפעה על דוחות, תעודות או אישור ההזמנה.
 * משותף לסיכום ההזמנה של הלקוח ולהזמנה בשם לקוח בניהול.
 */
export function recentlyOrderedProductIds(
  orders: Pick<Order, "id" | "status" | "date" | "lines">[],
  currentOrderId?: string | undefined,
): string[] {
  const since = isoFromToday(-RECENT_DAYS_FOR_SUGGESTIONS);
  const recent = orders
    .filter(
      (o) =>
        o.id !== currentOrderId &&
        o.status !== "draft" &&
        o.status !== "cancelled" &&
        o.date !== null &&
        o.date >= since,
    )
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return [...new Set(recent.flatMap((o) => o.lines.map((l) => l.productId)))];
}
