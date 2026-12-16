import { Link } from "@tanstack/react-router";

import type { AdminOrderView } from "@/hooks/use-orders";
import type { MergeBlock } from "@/hooks/use-same-day-order";
import { orderNumberLabel } from "@/lib/format";

/** בחלון האישור: ללקוח כבר יש הזמנה ליום+סבב+סניף האלה (החלטה 47) — קישור אליה, ומה אפשר לעשות. */
export function SameDayOrderNotice({
  existing,
  mergeBlock,
  issuedNumber,
}: {
  existing: AdminOrderView;
  mergeBlock: MergeBlock | null;
  issuedNumber: string | undefined;
}) {
  const { order } = existing;
  return (
    <span className="mt-1.5 block font-semibold text-destructive">
      ללקוח כבר יש {order.number === null ? "הזמנה קבועה" : orderNumberLabel(order.number)} ליום
      ולסבב האלה
      {order.branch ? ` (סניף ${order.branch.name})` : ""}.{" "}
      {mergeBlock === null
        ? "אפשר לאחד: כמויות של אותו מוצר יתחברו, וההערות יצורפו."
        : mergeBlock === "recurring"
          ? "הזמנה קבועה לא מתאחדת — ההזמנות יישארו נפרדות."
          : `הופקה לה תעודת משלוח${issuedNumber ? ` ${issuedNumber}` : ""}, ולכן ההזמנות יישארו נפרדות.`}{" "}
      <Link to="/admin/orders/$orderId" params={{ orderId: order.id }} className="underline">
        להזמנה הקיימת
      </Link>
    </span>
  );
}
