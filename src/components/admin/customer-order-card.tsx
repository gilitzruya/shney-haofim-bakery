import { Link } from "@tanstack/react-router";
import { AlertTriangle, ChevronLeft, MapPin, Phone } from "lucide-react";

import { DocumentStatusChip } from "@/components/admin/document-status-chip";
import { OrderChangeChip } from "@/components/admin/order-change-chip";
import { Chip, StatusChip } from "@/components/app/status-chip";
import { roundLabel, type Unit } from "@/data/catalog";
import type { AdminOrderView } from "@/hooks/use-orders";
import type { AdminDocument } from "@/lib/admin/accounting";
import { formatPhone, formatPrice, formatQty, orderNumberLabel } from "@/lib/format";

/** שורת מוצר בכרטיס: תמונה, שם, קוד וכמות. מחיר — רק כשרוצים לראות אותו (רשימת ההזמנות). */
export interface CustomerOrderCardLine {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  imageUrl: string | undefined;
  qty: number;
  unitPrice?: number | undefined;
}

/**
 * כרטיס הזמנה של לקוח — דוח החלוקה "לפי לקוח" ורשימת ההזמנות "פירוט מלא" (החלטה 37) מציגים
 * אותו כרטיס: שם (קישור להזמנה), כתובת וטלפון, הערה, מוצר בשורה עם תמונה וקוד, וסה״כ.
 * `orderDetails` מוסיף את מה שרשימת ההזמנות צריכה: תגיות סטטוס/קבועה, סניף · סבב · מספר הזמנה,
 * מחיר לשורה, קישור "פתיחת ההזמנה" ותעודת המשלוח.
 */
export function CustomerOrderCard({
  view,
  lines,
  orderDetails = false,
  document,
}: {
  view: AdminOrderView;
  lines: CustomerOrderCardLine[];
  orderDetails?: boolean | undefined;
  document?: AdminDocument | undefined;
}) {
  const { order } = view;
  return (
    <article className="overflow-hidden rounded-[16px] border border-border bg-card">
      <div className="border-b border-border px-3.5 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              to="/admin/orders/$orderId"
              params={{ orderId: order.id }}
              className="truncate text-[14px] font-bold text-heading no-underline"
            >
              {view.customerName}
            </Link>
            {orderDetails && order.source === "recurring" ? <Chip tone="muted">קבועה</Chip> : null}
          </div>
          {orderDetails ? <StatusChip status={order.status} /> : null}
        </div>
        {orderDetails ? (
          <div className="mt-1 flex empty:hidden">
            <OrderChangeChip order={order} />
          </div>
        ) : null}
        {orderDetails ? (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
            {order.branch ? <span>סניף {order.branch.name}</span> : null}
            <span>{roundLabel(order.round)}</span>
            {order.number !== null ? <span className="tabular-nums">{orderNumberLabel(order.number)}</span> : null}
          </div>
        ) : null}
        {view.customerAddress || view.customerPhone ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
            {view.customerAddress ? (
              <span className="flex items-center gap-1">
                <MapPin className="size-3.5" />
                {view.customerAddress}
              </span>
            ) : null}
            {view.customerPhone ? (
              <a
                href={`tel:${view.customerPhone}`}
                className="flex items-center gap-1 text-muted-foreground no-underline"
              >
                <Phone className="size-3.5" />
                {formatPhone(view.customerPhone)}
              </a>
            ) : null}
          </div>
        ) : null}
        {order.note ? (
          <div className="flex">
            <OrderNote note={order.note} />
          </div>
        ) : null}
      </div>
      <ul className="flex flex-col">
        {lines.map((line) => (
          <li
            key={line.productId}
            className="flex items-center justify-between gap-3 border-b border-border px-3.5 py-2 last:border-b-0"
          >
            <div className="flex min-w-0 items-center gap-3">
              <ProductThumb imageUrl={line.imageUrl} name={line.productName} />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[13px] text-foreground">{line.productName}</span>
                {line.sku ? <span className="text-[11px] text-muted-foreground">קוד {line.sku}</span> : null}
              </div>
            </div>
            <div className="shrink-0 text-end">
              <div className="text-[13.5px] font-bold text-heading">{formatQty(line.qty, line.unit)}</div>
              {line.unitPrice !== undefined ? (
                <div className="text-[11px] text-muted-foreground tabular-nums">
                  × {formatPrice(line.unitPrice)} = {formatPrice(line.unitPrice * line.qty)}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2 bg-card-muted px-3.5 py-2 text-[11.5px] text-muted-foreground">
        <span className="flex items-center gap-2">
          {lines.length} פריטים
          {orderDetails ? (
            <Link
              to="/admin/orders/$orderId"
              params={{ orderId: order.id }}
              className="flex items-center gap-0.5 font-semibold text-primary no-underline"
            >
              פתיחת ההזמנה
              <ChevronLeft className="size-3.5" />
            </Link>
          ) : null}
        </span>
        <span className="font-bold text-heading">
          {orderDetails ? <span className="font-normal text-muted-foreground">סה״כ (לפני מע״מ) </span> : null}
          {formatPrice(view.total)}
        </span>
      </div>
      {orderDetails && document ? (
        <div className="border-t border-border px-3.5 py-2">
          <DocumentStatusChip document={document} />
        </div>
      ) : null}
    </article>
  );
}

/** תמונת מוצר קטנה בשורה — בכרטיס הלקוח ובכרטיס המוצר של הליקוט. מוצר בלי תמונה: "?". */
export function ProductThumb({ imageUrl, name }: { imageUrl: string | undefined; name: string }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted">
      {imageUrl ? (
        <img src={imageUrl} alt={name} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span className="text-[10px] font-bold text-muted-foreground">?</span>
      )}
    </div>
  );
}

/** הערת ההזמנה במסך — מסגרת עבה וכתב מודגש, כמו בדף הליקוט המודפס (החלטה 36). */
export function OrderNote({ note }: { note: string }) {
  return (
    <div className="mt-1.5 flex items-start gap-1.5 self-start rounded-[8px] border-2 border-foreground px-2 py-1 text-[12.5px] font-bold text-foreground">
      <AlertTriangle className="mt-px size-3.5 shrink-0" />
      <span>הערה: {note}</span>
    </div>
  );
}
