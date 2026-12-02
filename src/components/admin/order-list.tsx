import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { Card } from "@/components/app/card";
import { DocumentStatusChip } from "@/components/admin/document-status-chip";
import type { AdminDocument } from "@/lib/admin/accounting";
import { Chip, StatusChip } from "@/components/app/status-chip";
import { roundLabel } from "@/data/catalog";
import { orderDate, type AdminOrderView } from "@/hooks/use-orders";
import { formatDate, formatPrice, formatQty, orderNumberLabel } from "@/lib/format";

/** רשימת הזמנות: כרטיסים במובייל, טבלה בדסקטופ. */
export function AdminOrderList({
  views,
  documentFor,
  showDate = false,
}: {
  views: AdminOrderView[];
  documentFor?: ((orderId: string) => AdminDocument | undefined) | undefined;
  showDate?: boolean;
}) {
  return (
    <>
      <div className="flex flex-col gap-2 md:hidden">
        {views.map((v) => (
          <OrderRowCard
            key={v.order.id}
            view={v}
            document={documentFor?.(v.order.id)}
            showDate={showDate}
          />
        ))}
      </div>
      <div className="hidden md:block">
        <OrdersTable views={views} documentFor={documentFor} showDate={showDate} />
      </div>
    </>
  );
}

/** פירוט מלא (החלטה 35): כל הזמנה עם המוצרים, הכמויות וההערה שלה, אחת אחרי השנייה — בלי
 *  להיכנס לכל הזמנה בנפרד. לעריכה/ביטול נכנסים להזמנה מהקישור שבתחתית הכרטיס. */
export function AdminOrderDetailsList({
  views,
  documentFor,
}: {
  views: AdminOrderView[];
  documentFor?: ((orderId: string) => AdminDocument | undefined) | undefined;
}) {
  return (
    <div className="flex flex-col gap-3">
      {views.map((v) => (
        <OrderDetailsCard key={v.order.id} view={v} document={documentFor?.(v.order.id)} />
      ))}
    </div>
  );
}

function OrderDetailsCard({ view, document }: { view: AdminOrderView; document?: AdminDocument | undefined }) {
  const { order } = view;
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <div className="truncate text-[14.5px] font-bold text-heading">{view.customerName}</div>
            {order.source === "recurring" ? <Chip tone="muted">קבועה</Chip> : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
            {order.branch ? <span>סניף {order.branch.name}</span> : null}
            <span>{roundLabel(order.round)}</span>
            {order.number !== null ? <span className="tabular-nums">{orderNumberLabel(order.number)}</span> : null}
          </div>
        </div>
        <StatusChip status={order.status} />
      </div>

      {order.note ? (
        <div className="mt-2.5 rounded-[10px] bg-card-muted px-3 py-2">
          <div className="text-[11px] font-semibold text-muted-foreground">הערה למאפייה</div>
          <div className="mt-0.5 text-[13px] text-foreground">{order.note}</div>
        </div>
      ) : null}

      <div className="mt-2.5 divide-y divide-border border-t border-border">
        {order.lines.map((line) => (
          <div key={line.productId} className="flex items-baseline gap-3 py-1.5 text-[13px]">
            <span className="min-w-0 flex-1 text-foreground">{line.productName}</span>
            <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums">
              {formatQty(line.qty, line.unit)} × {formatPrice(line.unitPrice)}
            </span>
            <span className="w-[76px] shrink-0 text-end font-semibold text-foreground tabular-nums">
              {formatPrice(line.unitPrice * line.qty)}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
        <Link
          to="/admin/orders/$orderId"
          params={{ orderId: order.id }}
          className="flex items-center gap-0.5 text-[12px] font-semibold text-primary no-underline"
        >
          פתיחת ההזמנה
          <ChevronLeft className="size-3.5" />
        </Link>
        <div className="text-end">
          <span className="text-[11px] text-muted-foreground">סה״כ (לפני מע״מ) </span>
          <span className="text-[15px] font-bold text-heading">{formatPrice(view.total)}</span>
        </div>
      </div>

      {document ? (
        <div className="mt-2">
          <DocumentStatusChip document={document} />
        </div>
      ) : null}
    </Card>
  );
}

function OrderRowCard({
  view,
  document,
  showDate = false,
}: {
  view: AdminOrderView;
  document?: AdminDocument | undefined;
  showDate?: boolean;
}) {
  const unitsCount = view.order.lines.reduce((sum, l) => sum + l.qty, 0);
  const card = (
    <Link
      to="/admin/orders/$orderId"
      params={{ orderId: view.order.id }}
      className="block no-underline"
    >
      <Card className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <div className="truncate text-[14.5px] font-bold text-heading">{view.customerName}</div>
                {view.order.source === "recurring" ? <Chip tone="muted">קבועה</Chip> : null}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                {showDate ? (
                  <span className="font-medium text-foreground">{formatDate(orderDate(view.order))}</span>
                ) : null}
                {view.order.branch ? <span>סניף {view.order.branch.name}</span> : null}
                <span>{roundLabel(view.order.round)}</span>
                {view.order.number !== null ? (
                  <span className="tabular-nums">{orderNumberLabel(view.order.number)}</span>
                ) : null}
              </div>
            </div>
            <StatusChip status={view.order.status} />
          </div>
          <div className="mt-1.5 flex items-end justify-between gap-2">
            <div className="text-[11.5px] font-semibold text-primary">פירוט הזמנה</div>
            <div className="text-end">
              <div className="text-[15px] font-bold text-heading">{formatPrice(view.total)}</div>
              <div className="text-[11px] text-muted-foreground">
                {view.itemsCount} מוצרים · {Math.round(unitsCount)} יח׳
              </div>
            </div>
          </div>
        </div>
        <ChevronLeft className="mt-0.5 size-4 shrink-0 text-primary" />
      </Card>
    </Link>
  );


  if (!document) return card;

  return (
    <div>
      {card}
      <div className="mt-1 pe-1">
        <DocumentStatusChip document={document} />
      </div>
    </div>
  );
}

function OrdersTable({
  views,
  documentFor,
  showDate = false,
}: {
  views: AdminOrderView[];
  documentFor?: ((orderId: string) => AdminDocument | undefined) | undefined;
  showDate?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-card">
      <table className="w-full text-right text-[13px]">
        <thead>
          <tr className="border-b border-border bg-card-muted text-[11.5px] text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">לקוח</th>
            {showDate ? <th className="px-4 py-2.5 font-semibold">תאריך</th> : null}
            <th className="px-4 py-2.5 font-semibold">סבב</th>
            <th className="px-4 py-2.5 font-semibold">פריטים</th>
            <th className="px-4 py-2.5 font-semibold">סה״כ</th>
            <th className="px-4 py-2.5 font-semibold">סטטוס</th>
            {documentFor ? <th className="px-4 py-2.5 font-semibold">מסמך</th> : null}
            <th className="px-4 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {views.map((v) => (
            <tr key={v.order.id} className="border-b border-border last:border-b-0">
              <td className="px-4 py-3 font-semibold text-heading">
                <span className="flex items-center gap-1.5">
                  {v.customerName}
                  {v.order.source === "recurring" ? <Chip tone="muted">קבועה</Chip> : null}
                </span>
                {v.order.branch ? (
                  <span className="block text-[11px] font-normal text-muted-foreground">סניף {v.order.branch.name}</span>
                ) : null}
                {v.order.number !== null ? (
                  <span className="block text-[11px] font-normal text-muted-foreground tabular-nums">
                    {orderNumberLabel(v.order.number)}
                  </span>
                ) : null}
              </td>
              {showDate ? (
                <td className="px-4 py-3 text-muted-foreground">{formatDate(orderDate(v.order))}</td>
              ) : null}
              <td className="px-4 py-3 text-muted-foreground">{roundLabel(v.order.round)}</td>
              <td className="px-4 py-3 text-muted-foreground">{v.itemsCount}</td>
              <td className="px-4 py-3 font-semibold text-foreground">{formatPrice(v.total)}</td>
              <td className="px-4 py-3">
                <StatusChip status={v.order.status} />
              </td>
              {documentFor ? (
                <td className="px-4 py-3">
                  <DocumentStatusChip document={documentFor(v.order.id)} />
                </td>
              ) : null}
              <td className="px-4 py-3 text-left">
                <Link
                  to="/admin/orders/$orderId"
                  params={{ orderId: v.order.id }}
                  className="text-[12.5px] font-semibold text-primary no-underline"
                >
                  פירוט
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
