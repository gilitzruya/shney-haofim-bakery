import { Chip } from "@/components/app/status-chip";
import { adminEditedLast, isMovedOccurrence, type Order } from "@/hooks/use-orders";
import { formatIsraelDayTime } from "@/lib/format";

/** סימון בניהול: מי שינה או ביטל את ההזמנה אחרי שנוצרה, ומתי — הלקוח (החלטה 46) או
 * המאפייה (החלטות 48, 51). אם שניהם עדכנו — העדכון האחרון. שום דבר — אם לא השתנתה. */
export function OrderChangeChip({ order }: { order: Order }) {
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
  const at = isCancelled ? order.cancelledAt : byAdmin ? order.adminEditedAt : order.customerEditedAt;
  return (
    <Chip
      tone={isCancelled ? "error" : byAdmin ? "muted" : "neutral"}
      className="shrink-0 whitespace-nowrap"
    >
      {action} {byAdmin ? "ע״י המאפייה" : "ע״י הלקוח"}
      {at ? ` · ${formatIsraelDayTime(at)}` : ""}
    </Chip>
  );
}
