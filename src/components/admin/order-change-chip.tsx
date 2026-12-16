import { Chip } from "@/components/app/status-chip";
import { adminEditedLast, isMovedOccurrence, type Order } from "@/hooks/use-orders";
import { formatIsraelDayTime } from "@/lib/format";

/** סימון בניהול: מי שינה או ביטל את ההזמנה אחרי שנוצרה — הלקוח (החלטה 46) או המאפייה
 * (החלטה 48). אם שניהם עדכנו — העדכון האחרון. שום דבר — אם לא השתנתה.
 * `withTime` — במסך ההזמנה; ברשימות צרות בלי. */
export function OrderChangeChip({ order, withTime = false }: { order: Order; withTime?: boolean }) {
  const isCancelled = order.status === "cancelled";
  const byAdmin = isCancelled ? !order.cancelledByCustomer : adminEditedLast(order);
  if (!isCancelled && !byAdmin && !order.customerEditedAt) return null;

  const action = isMovedOccurrence(order)
    ? "הועברה ליום אחר"
    : order.mergedIntoOrderId
      ? "אוחדה"
      : isCancelled
        ? "בוטלה"
        : "עודכנה";
  // מועד ביטול של המאפייה לא נשמר — בלי שעה.
  const at = byAdmin ? (isCancelled ? null : order.adminEditedAt) : order.customerEditedAt;
  return (
    <Chip
      tone={isCancelled ? "error" : byAdmin ? "muted" : "neutral"}
      className="shrink-0 whitespace-nowrap"
    >
      {action} {byAdmin ? "ע״י המאפייה" : "ע״י הלקוח"}
      {withTime && at ? ` · ${formatIsraelDayTime(at)}` : ""}
    </Chip>
  );
}
