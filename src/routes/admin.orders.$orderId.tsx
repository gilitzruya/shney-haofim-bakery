import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { Copy, FileText, Info, MapPin, Pencil, Phone, Plus, RotateCcw, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { AdminShell } from "@/components/admin/admin-shell";
import { PageTitleBar, Section } from "@/components/app/app-shell";
import { Button } from "@/components/app/button";
import { Card, EmptyState } from "@/components/app/card";
import { BranchPicker, FormField, TextArea, TextInput } from "@/components/app/form-controls";
import { ProductPlaceholder, QuantityStepper } from "@/components/app/product-card";
import { StatusChip } from "@/components/app/status-chip";
import { findProduct, roundLabel, ROUNDS, type RoundId } from "@/data/catalog";
import { useAdminOrderView, useAdminUpdateOrderLines, useCancelOrder, useRestoreOrder, isMovedOccurrence, orderDate, type AdminOrderView, type CartLineInput } from "@/hooks/use-orders";
import { useCustomer, useCustomerPriceMap } from "@/hooks/use-customers";
import { useSameDayOrder } from "@/hooks/use-same-day-order";
import {
  useAdminOrdersForDateWithRecurring,
  useMaterializeRecurringOccurrence,
  parseVirtualOrderId,
} from "@/hooks/use-recurring";
import { DocumentStatusChip } from "@/components/admin/document-status-chip";
import { formatCutoff, isCutoffPassed } from "@/lib/cutoff";
import { OrderChangeChip } from "@/components/admin/order-change-chip";
import { RoundPicker } from "@/components/admin/order-lines-editor";
import { SameDayOrderNotice } from "@/components/admin/same-day-order-notice";
import { OrderProductPicker } from "@/components/admin/order-product-picker";
import { useDocuments, useIssueDocuments } from "@/hooks/use-documents";
import { deliveryNoteProblem, documentCustomerCode, latestIssuedDeliveryNote } from "@/lib/admin/accounting";
import { isoFromToday } from "@/lib/admin/dates";
import { priceFor } from "@/lib/admin/pricing";
import { errorMessage } from "@/lib/error-message";
import { clampQty, formatLongDate, formatPhone, formatPrice, formatQty, orderNumberLabel } from "@/lib/format";

export const Route = createFileRoute("/admin/orders/$orderId")({
  head: () => ({
    meta: [
      { title: "פירוט הזמנה — ניהול המאפייה" },
      { name: "description", content: "פירוט הזמנה של לקוח: מוצרים, כמויות, סבב אספקה ופרטי קשר." },
      { property: "og:title", content: "פירוט הזמנה — ניהול המאפייה" },
      { property: "og:description", content: "פירוט מלא של הזמנת לקוח לקראת האספקה." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminOrderDetailPage,
});

function AdminOrderDetailPage() {
  const { orderId } = useParams({ from: "/admin/orders/$orderId" });
  const virtual = parseVirtualOrderId(orderId);
  if (virtual) return <VirtualOccurrenceDetailPage recurringId={virtual.recurringId} date={virtual.date} />;
  return <RealOrderDetailPage orderId={orderId} />;
}

/** מופע של הזמנה קבועה לתאריך שעוד לא ננעל — אותו מסך כמו הזמנה רגילה, אבל צפייה וכניסה
 * לעריכה לא יוצרות כלום. רשומת `orders` נוצרת רק בשמירת שינוי, באישור ביטול או בהפקת תעודה
 * (PRD החלטה 41), ואז עוברים לכתובת של ההזמנה האמיתית. */
function VirtualOccurrenceDetailPage({ recurringId, date }: { recurringId: string; date: string }) {
  const { views, isLoading } = useAdminOrdersForDateWithRecurring(date);
  const materialize = useMaterializeRecurringOccurrence();
  // המופע נעלם מהרשימה ברגע המימוש — מחזיקים אותו על המסך עד שהפעולה מסתיימת.
  const [inProgress, setInProgress] = useState<AdminOrderView | null>(null);
  // בלי סינון isVirtual: אם מועד הסגירה עבר באמצע עריכה, ממשיכים על ההזמנה שנוצרה בלי לאבד אותה.
  const view = inProgress ?? views.find((v) => v.order.recurringId === recurringId);

  if (!view) {
    return (
      <AdminShell>
        <Section className="pt-4 pb-10">
          <OrdersTitleBar title="פירוט הזמנה" date={date} />
          {isLoading ? null : (
            <EmptyState title="ההזמנה לא נמצאה" description="ייתכן שההזמנה הקבועה כבר לא חלה על התאריך הזה." />
          )}
        </Section>
      </AdminShell>
    );
  }

  const realize = async () => {
    setInProgress(view);
    try {
      return await materialize.mutateAsync({ recurringId, date });
    } catch (err) {
      setInProgress(null);
      throw err;
    }
  };

  return <OrderDetail view={view} realize={realize} />;
}

/** כותרת עם חץ חזרה לרשימת ההזמנות — לתאריך של ההזמנה, ולא ל"מחר" (ברירת המחדל של הרשימה). */
function OrdersTitleBar({ title, date }: { title: string; date: string | null }) {
  const navigate = useNavigate();
  return (
    <PageTitleBar
      title={title}
      onBack={() => void navigate({ to: "/admin/orders", search: date ? { date } : {} })}
    />
  );
}

function RealOrderDetailPage({ orderId }: { orderId: string }) {
  const { view, isLoading } = useAdminOrderView(orderId);

  if (!view) {
    return (
      <AdminShell>
        <Section className="pt-4 pb-10">
          <OrdersTitleBar title="פירוט הזמנה" date={null} />
          {isLoading ? null : (
            <EmptyState title="ההזמנה לא נמצאה" description="ייתכן שההזמנה נמחקה או שהקישור אינו תקין." />
          )}
        </Section>
      </AdminShell>
    );
  }

  return <OrderDetail view={view} />;
}

/** `realize` — רק למופע של הזמנה קבועה: יוצר ממנו הזמנה אמיתית ומחזיר את המזהה שלה. */
function OrderDetail({ view, realize }: { view: AdminOrderView; realize?: (() => Promise<string>) | undefined }) {
  const navigate = useNavigate();
  const { documents } = useDocuments();
  const issueDocuments = useIssueDocuments();
  const updateLines = useAdminUpdateOrderLines();
  const cancelOrder = useCancelOrder();
  const restoreOrder = useRestoreOrder();
  const priceMap = useCustomerPriceMap(view.order.customerId);
  const [editing, setEditing] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [moveDate, setMoveDate] = useState("");
  const [moveRound, setMoveRound] = useState<RoundId>(view.order.round);
  const [moveBranchId, setMoveBranchId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmIssue, setConfirmIssue] = useState(false);
  const [working, setWorking] = useState(false);

  const { order } = view;
  const orderId = order.id;
  const isVirtual = view.isVirtual === true;
  const doc = documents.find((d) => d.orderId === orderId && d.type === "delivery_note");
  const issuedDoc = latestIssuedDeliveryNote(documents, orderId);
  const isCancelled = order.status === "cancelled";
  const movedAway = isMovedOccurrence(order);
  const { view: mergedInto } = useAdminOrderView(order.mergedIntoOrderId ?? undefined);

  // העברה ליום/סבב/סניף אחר (החלטה 47). הסבב והסניף הנוכחיים נשארים לבחירה גם אם כבר לא פעילים.
  const { customer } = useCustomer(order.customerId);
  const currentBranchId = order.branch?.id ?? null;
  const branches = (customer?.branches ?? []).filter((b) => b.active || b.id === currentBranchId);
  const rounds = ROUNDS.filter((r) => r.id === order.round || customer?.allowedRounds.includes(r.id));
  const dateChanged = moveDate !== order.date;
  const moved = editing && (dateChanged || moveRound !== order.round || moveBranchId !== currentBranchId);
  const sameDay = useSameDayOrder({
    customerId: order.customerId,
    date: moveDate || orderDate(order),
    round: moveRound,
    branchId: moveBranchId,
    excludeOrderId: orderId,
    isRecurring: order.source === "recurring",
  });
  const sameDayOrder = moved ? sameDay.existing : undefined;
  const mergeTarget = sameDay.mergeBlock === null ? sameDayOrder : undefined;

  /** מריץ פעולה על ההזמנה האמיתית. במופע קבוע ההזמנה נוצרת כאן, ובסוף עוברים אליה — גם אם
   * הפעולה עצמה נכשלה, כדי שיראו מה נוצר ויוכלו לנסות שוב. */
  const runOnOrder = async (action: (id: string) => Promise<void>, failure: string) => {
    if (working) return;
    setWorking(true);
    let realId: string | null = null;
    try {
      realId = realize ? await realize() : orderId;
      await action(realId);
    } catch (err) {
      toast.error(errorMessage(err, failure));
    } finally {
      setWorking(false);
      if (realize && realId) {
        void navigate({ to: "/admin/orders/$orderId", params: { orderId: realId }, replace: true });
      }
    }
  };

  const doCancel = () => {
    setConfirmCancel(false);
    void runOnOrder(async (id) => {
      await cancelOrder.mutateAsync(id);
      setEditing(false);
      toast.success("ההזמנה בוטלה. הלקוח יראה את הביטול");
    }, "ביטול ההזמנה נכשל");
  };

  const doRestore = () => {
    restoreOrder.mutate(order.id);
    toast.success("ההזמנה שוחזרה");
  };

  /** בעריכה: מחיר חי (מחירון הלקוח) לתצוגה מקדימה. שלא בעריכה: ה-snapshot של ההזמנה.
   * מוצר שנמחק מהקטלוג אחרי שנכנס להזמנה שומר את ה-snapshot שלו (שם, מק"ט, מחיר) — אחרת השמירה
   * הייתה כותבת אותו בלי שם ובמחיר 0. */
  const linesChanged =
    Object.values(quantities).filter((qty) => qty > 0).length !== order.lines.length ||
    order.lines.some((l) => quantities[l.productId] !== l.qty);
  // שינוי תאריך/הערה בלבד לא מתמחר מחדש את ההזמנה.
  const currentLines: CartLineInput[] = editing && linesChanged
    ? Object.entries(quantities)
        .filter(([, qty]) => qty > 0)
        .flatMap(([productId, qty]): CartLineInput[] => {
          const product = findProduct(productId);
          if (product) {
            return [
              {
                productId,
                productName: product.name,
                sku: product.sku ?? null,
                unit: product.unit,
                qty,
                unitPrice: priceFor(product, priceMap),
              },
            ];
          }
          const original = order.lines.find((l) => l.productId === productId);
          return original ? [{ ...original, qty }] : [];
        })
    : order.lines;

  const total = currentLines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  // ההערה נשמרת רק אם שונתה — כדי ששמירה של מוצרים בלבד לא תיגע בה.
  const noteChanged = editing && note.trim() !== (order.note ?? "");

  const startEdit = () => {
    const map: Record<string, number> = {};
    for (const l of order.lines) map[l.productId] = l.qty;
    setQuantities(map);
    setNote(order.note ?? "");
    setMoveDate(orderDate(order));
    setMoveRound(order.round);
    setMoveBranchId(currentBranchId);
    setAdding(false);
    setEditing(true);
  };

  const setQty = (productId: string, qty: number) =>
    setQuantities((q) => {
      const next = { ...q };
      if (qty <= 0) delete next[productId];
      else next[productId] = qty;
      return next;
    });

  const saveSummary = () => {
    const originalMap: Record<string, number> = {};
    for (const l of order.lines) originalMap[l.productId] = l.qty;
    const currentMap = quantities;

    const added = Object.entries(currentMap).filter(([id, qty]) => qty > 0 && !(id in originalMap));
    const removed = Object.entries(originalMap).filter(([id, qty]) => (currentMap[id] ?? 0) <= 0);
    const changed = Object.entries(currentMap).filter(([id, qty]) => {
      const originalQty = originalMap[id];
      return qty > 0 && originalQty !== undefined && qty !== originalQty;
    });

    return { added, removed, changed, originalCount: order.lines.length, newCount: currentLines.length };
  };

  const save = (mergeIntoId?: string) => {
    setConfirmSave(false);
    void runOnOrder(async (id) => {
      const resultId = await updateLines.mutateAsync({
        orderId: id,
        // מופע קבוע שמומש הרגע — המסך עוד לא ראה את ההזמנה האמיתית.
        expectedUpdatedAt: realize ? null : order.updatedAt,
        lines: currentLines,
        ...(noteChanged ? { note: note.trim() } : {}),
        ...(moved ? { move: { date: moveDate, round: moveRound, branchId: moveBranchId } } : {}),
        mergeIntoId,
      });
      setEditing(false);
      if (mergeIntoId) {
        toast.success("ההזמנות אוחדו. הלקוח יראה את השינוי");
        void navigate({ to: "/admin/orders/$orderId", params: { orderId: resultId } });
        return;
      }
      toast.success("ההזמנה עודכנה. הלקוח יראה את השינוי");
    }, "שמירת השינויים נכשלה");
  };

  const promptSave = () => {
    if (!moveDate) {
      toast.error("יש לבחור תאריך אספקה");
      return;
    }
    if (dateChanged && moveDate < isoFromToday(0)) {
      toast.error("תאריך האספקה שנבחר כבר עבר");
      return;
    }
    const { added, removed, changed } = saveSummary();
    // מופע קבוע בלי שינוי — לא מנתקים אותו מההזמנה הקבועה.
    if (isVirtual && !moved && !noteChanged && added.length + removed.length + changed.length === 0) {
      setEditing(false);
      toast.info("לא היו שינויים לשמור");
      return;
    }
    setConfirmSave(true);
  };

  // התעודה בריווחית משקפת את ההזמנה כפי שהייתה ברגע ההפקה; עריכה/ביטול אחריה דורשים תעודה
  // חדשה, ואת הישנה המנהל מבטל ידנית בריווחית (PRD החלטה 23).
  const changedSinceIssued = !!issuedDoc && order.updatedAt > issuedDoc.createdAt;
  // אותה בדיקה שהשרת עושה — מוצגת בחלון האישור לפני שנשלח משהו לריווחית.
  const issueProblem = deliveryNoteProblem(view);

  const issue = () => {
    setConfirmIssue(false);
    void runOnOrder(async (id) => {
      const { issued, firstError } = await issueDocuments.mutateAsync({ orderIds: [id] });
      if (issued > 0) toast.success("תעודת המשלוח הופקה בריווחית");
      else toast.error(firstError ?? "הפקת תעודת המשלוח נכשלה");
    }, "הפקת תעודת המשלוח נכשלה");
  };

  if (editing && adding) {
    return (
      <OrderProductPicker
        quantities={quantities}
        total={total}
        priceMap={priceMap}
        onSetQty={(id, qty) => setQty(id, qty)}
        onBumpQty={(id, delta) => {
          const product = findProduct(id);
          if (!product) return;
          setQty(id, clampQty(product, (quantities[id] ?? 0) + delta));
        }}
        onDone={() => setAdding(false)}
      />
    );
  }

  return (
    <AdminShell>
      <Section className="pt-4 pb-28">
        <OrdersTitleBar title={view.customerName} date={view.order.date} />

        {isVirtual ? (
          <div className="mb-3 flex items-start gap-1.5 rounded-[10px] bg-card-muted px-3 py-2.5 text-[12px] font-semibold text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0 text-primary" />
            <span>אספקה צפויה מתוך הזמנה קבועה. שינוי או ביטול כאן חלים רק על התאריך הזה.</span>
          </div>
        ) : null}

        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14.5px] font-bold text-heading">{formatLongDate(orderDate(order))}</span>
            {isVirtual ? null : <StatusChip status={order.status} />}
          </div>
          {isVirtual ? null : (
            <div className="mt-1.5 flex">
              <OrderChangeChip order={order} />
            </div>
          )}
          <div className="mt-1.5 text-[12px] text-muted-foreground">
            {order.number === null ? null : (
              <>
                <span className="tabular-nums">{orderNumberLabel(order.number)}</span> ·{" "}
              </>
            )}
            {roundLabel(order.round)} ·{" "}
            {currentLines.length} פריטים
            {order.branch ? ` · סניף ${order.branch.name}` : null}
            {/* הזמנה לסניף (החלטה 54): על איזה לקוח בריווחית התעודה תצא — מספר הסניף, או קוד הלקוח. */}
            {order.branch ? ` · תעודה על לקוח ${documentCustomerCode(view) ?? "—"} בריווחית` : null}
          </div>
          {/* הזמנה שמקורה בהזמנה קבועה — קישור חזרה לתבנית (PRD §4). */}
          {order.recurringId ? (
            <Link
              to="/admin/customers/$customerId/recurring/$recurringId"
              params={{ customerId: order.customerId, recurringId: order.recurringId }}
              className="mt-1.5 inline-block rounded-full bg-card-muted px-3 py-[3px] text-[10.5px] font-bold text-muted-foreground"
            >
              מתוך הזמנה קבועה
            </Link>
          ) : null}
          <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3 text-[12px] text-muted-foreground">
            {(order.branch?.address ?? view.customerAddress) ? (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5 shrink-0" />
                {order.branch?.address ?? view.customerAddress}
              </span>
            ) : null}
            {view.customerPhone ? (
              <span className="flex items-center gap-1.5">
                <Phone className="size-3.5 shrink-0" />
                {formatPhone(view.customerPhone)}
              </span>
            ) : null}
          </div>
        </Card>

        {editing ? (
          <Card className="mt-3">
            <div className="flex flex-col gap-2">
              <div className="text-[12px] font-semibold text-muted-foreground">תאריך אספקה</div>
              <TextInput
                type="date"
                value={moveDate}
                min={isoFromToday(0)}
                onChange={(e) => setMoveDate(e.target.value)}
                aria-label="תאריך אספקה"
              />
            </div>
            {branches.length > 0 ? (
              <div className="mt-3">
                <BranchPicker branches={branches} value={moveBranchId} onChange={setMoveBranchId} />
              </div>
            ) : null}
            <div className="mt-3">
              <RoundPicker rounds={rounds} value={moveRound} onChange={setMoveRound} />
            </div>
            <div className="mt-3">
              <FormField label="הערה להזמנה">
                <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="הערות אספקה…" />
              </FormField>
            </div>
          </Card>
        ) : order.note ? (
          <Card className="mt-3 bg-card-muted">
            <div className="text-[11.5px] font-semibold text-muted-foreground">הערה למאפייה</div>
            <div className="mt-1 text-[13px] text-foreground">{order.note}</div>
          </Card>
        ) : null}

        <div className="mt-4 mb-2 flex flex-col gap-2">
          {editing ? (
            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[12px] font-bold text-primary"
              >
                <Plus className="size-3.5" />
                הוספת מוצרים
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {isCancelled || order.status === "completed" ? null : (
                <>
                  <button
                    type="button"
                    disabled={working}
                    onClick={startEdit}
                    className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[12px] font-bold text-primary"
                  >
                    <Pencil className="size-3.5" />
                    עריכת ההזמנה
                  </button>
                  <button
                    type="button"
                    disabled={working}
                    onClick={() => setConfirmCancel(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-destructive bg-destructive-bg px-3 py-1.5 text-[12px] font-bold text-destructive"
                  >
                    <XCircle className="size-3.5" />
                    ביטול ההזמנה
                  </button>
                </>
              )}
              {/* שכפול לכל הזמנה, גם שהושלמה או בוטלה (מופע קבוע — אחרי שנוצרה ממנו הזמנה) — נפתח כהזמנה חדשה בשם הלקוח, ממולאת. */}
              {isVirtual ? null : (
                <Link
                  to="/admin/customers/$customerId/new-order"
                  params={{ customerId: order.customerId }}
                  search={{ type: "onetime", copyFrom: order.id }}
                  className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[12px] font-bold text-primary no-underline"
                >
                  <Copy className="size-3.5" />
                  שכפול כהזמנה חדשה
                </Link>
              )}
            </div>
          )}
          <h2 className="text-[15px] font-bold text-heading">מוצרים בהזמנה</h2>
        </div>

        <div className="flex flex-col gap-2">
          {currentLines.length === 0 ? (
            <EmptyState title="אין מוצרים בהזמנה" description="אפשר להוסיף מוצרים דרך החיפוש למעלה." />
          ) : (
            currentLines.map((line) => {
              const catalogProduct = findProduct(line.productId);
              const imageUrl = catalogProduct?.imageUrl;
              return (
                <Card key={line.productId} className="flex items-center gap-2.5">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={line.productName}
                      loading="lazy"
                      className="aspect-square size-[56px] shrink-0 rounded-[10px] object-contain"
                    />
                  ) : (
                    <ProductPlaceholder className="size-[56px]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold text-foreground">{line.productName}</div>
                    <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                      קוד פריט: <span className="font-semibold text-foreground">{line.sku ?? line.productId}</span>
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                      {formatQty(line.qty, line.unit)} × {formatPrice(line.unitPrice)} ={" "}
                      <span className="font-semibold text-foreground">{formatPrice(line.unitPrice * line.qty)}</span>
                    </div>
                  </div>
                  {editing && catalogProduct ? (
                    <QuantityStepper
                      product={catalogProduct}
                      qty={line.qty}
                      compact
                      onChange={(delta) => setQty(line.productId, clampQty(catalogProduct, line.qty + delta))}
                      onSetQty={(qty) => setQty(line.productId, qty)}
                    />
                  ) : editing ? (
                    // מוצר שנמחק מהקטלוג — אין לו כמות מינימום/קפיצה, ולכן רק הסרה מההזמנה.
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-[11px] text-destructive">נמחק מהקטלוג</span>
                      <Button size="sm" variant="secondary" onClick={() => setQty(line.productId, 0)}>
                        <Trash2 className="size-4" />
                        הסרה
                      </Button>
                    </div>
                  ) : null}
                </Card>
              );
            })
          )}
        </div>

        <Card className="mt-3 bg-card-muted">
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-bold text-foreground">
              סה״כ <span className="text-[11px] font-normal text-muted-foreground">(לפני מע״מ)</span>
            </span>
            <span className="text-[19px] font-bold text-heading">{formatPrice(total)}</span>
          </div>
        </Card>

        {editing || isCancelled || order.status === "completed" ? null : (
          <div className="mt-4 flex flex-col gap-2 rounded-[16px] border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-bold text-heading">תעודת משלוח</span>
              <DocumentStatusChip document={doc} />
            </div>
            {doc?.error ? <span className="text-[11.5px] text-destructive">{doc.error}</span> : null}
            {changedSinceIssued ? (
              <span className="text-[11.5px] text-destructive">
                ההזמנה השתנתה מאז שהופקה תעודה {issuedDoc?.number}. יש להפיק תעודה חדשה.
              </span>
            ) : null}
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <Button
                variant="secondary"
                size="lg"
                className="w-full md:w-auto"
                loading={working}
                onClick={() => setConfirmIssue(true)}
              >
                <FileText className="size-4" />
                {issuedDoc ? "הפקה מחדש" : "הפקת תעודת משלוח"}
              </Button>
              {issuedDoc?.link ? (
                <a
                  href={issuedDoc.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[12px] font-semibold text-primary no-underline"
                >
                  צפייה בתעודה
                </a>
              ) : null}
              <Link to="/admin/documents" className="text-[12px] font-semibold text-primary no-underline">
                ליומן המסמכים
              </Link>
            </div>
            <span className="text-[11px] text-muted-foreground">
              התעודה מופקת בריווחית עם המוצרים והמחירים שבהזמנה (לפני מע״מ).
            </span>
          </div>
        )}

        {editing || !isCancelled ? null : (
          <div className="mt-4 flex flex-col gap-2 rounded-[16px] border border-destructive bg-destructive-bg p-3.5">
            <span className="text-[13.5px] font-bold text-destructive">
              {movedAway
                ? "האספקה הועברה ליום אחר"
                : `ההזמנה בוטלה ${order.cancelledByCustomer ? "ע״י הלקוח" : "ע״י המאפייה"}`}
            </span>
            {order.mergedIntoOrderId ? (
              <span className="text-[11.5px] text-foreground">
                המוצרים שלה נוספו להזמנה אחרת, וכדאי לבדוק אותה לפני שחזור.{" "}
                <Link
                  to="/admin/orders/$orderId"
                  params={{ orderId: order.mergedIntoOrderId }}
                  className="font-semibold text-primary"
                >
                  {mergedInto ? `ל${orderNumberLabel(mergedInto.order.number)}` : "להזמנה"}
                </Link>
              </span>
            ) : null}
            <span className="text-[11.5px] text-muted-foreground">
              ההזמנה אינה נכללת בדוחות הייצור והחלוקה.{movedAway ? "" : " אפשר לשחזר אותה במידת הצורך."}
            </span>
            {issuedDoc ? (
              <span className="text-[11.5px] text-destructive">
                להזמנה הופקה תעודת משלוח {issuedDoc.number} — יש לבטל אותה ידנית בריווחית.
              </span>
            ) : null}
            {movedAway ? null : (
              <Button variant="secondary" size="lg" className="w-full md:w-auto" onClick={doRestore}>
                <RotateCcw className="size-4" />
                שחזור ההזמנה
              </Button>
            )}
          </div>
        )}

        {order.status === "completed" ? (
          <div className="mt-4 rounded-[16px] border border-border bg-card-muted p-3.5 text-[11.5px] text-muted-foreground">
            ההזמנה הושלמה — תאריך האספקה חלף, ולא ניתן עוד לערוך, לבטל או לשחזר אותה.
          </div>
        ) : null}
      </Section>

      <AlertDialog open={confirmSave} onOpenChange={setConfirmSave}>
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>לאשר את השינויים בהזמנה?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block">
                ההזמנה של {view.customerName} לתאריך {formatLongDate(orderDate(order))} תעודכן.
              </span>
              {moved && moveDate ? (
                <span className="mt-1.5 block font-semibold text-foreground">
                  מועד חדש: {formatLongDate(moveDate)} · {roundLabel(moveRound)}
                  {moveBranchId ? ` · סניף ${branches.find((b) => b.id === moveBranchId)?.name ?? ""}` : null}
                </span>
              ) : null}
              {sameDayOrder ? (
                <SameDayOrderNotice
                  existing={sameDayOrder}
                  mergeBlock={sameDay.mergeBlock}
                  issuedNumber={sameDay.issuedNumber}
                />
              ) : null}
              {moved && dateChanged && order.recurringId ? (
                <span className="mt-1.5 block">
                  רק האספקה הזו עוברת. היא תתנתק מההזמנה הקבועה, ושאר האספקות ימשיכו כרגיל.
                </span>
              ) : null}
              {moved && issuedDoc ? (
                <span className="mt-1.5 block text-destructive">
                  תעודת המשלוח {issuedDoc.number} תישאר בריווחית עם המועד הקודם — יש לבטל אותה שם ידנית
                  ולהפיק חדשה.
                </span>
              ) : null}
              {(() => {
                const summary = saveSummary();
                const parts = [];
                if (summary.added.length) parts.push(`${summary.added.length} פריטים חדשים`);
                if (summary.removed.length) parts.push(`${summary.removed.length} פריטים הוסרו`);
                if (summary.changed.length) parts.push(`${summary.changed.length} פריטים שונו בכמות`);
                if (noteChanged) parts.push("ההערה עודכנה");
                if (parts.length === 0) parts.push(moved ? "המוצרים לא השתנו" : "לא זוהו שינויים");
                return (
                  <span className="mt-1.5 block">
                    {parts.join(" · ")} ({summary.originalCount} פריטים → {summary.newCount} פריטים)
                  </span>
                );
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogCancel>חזרה</AlertDialogCancel>
            {mergeTarget ? (
              <>
                <AlertDialogAction
                  className="border border-primary bg-primary-soft text-primary hover:bg-primary-soft"
                  onClick={() => save()}
                >
                  להשאיר נפרדות
                </AlertDialogAction>
                <AlertDialogAction
                  disabled={currentLines.length === 0}
                  onClick={() => save(mergeTarget.order.id)}
                >
                  איחוד ל{orderNumberLabel(mergeTarget.order.number)}
                </AlertDialogAction>
              </>
            ) : (
              <AlertDialogAction disabled={moved && sameDay.isLoading} onClick={() => save()}>
                אישור השינויים
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmIssue} onOpenChange={setConfirmIssue}>
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>{issuedDoc ? "להפיק תעודת משלוח חדשה?" : "להפיק תעודת משלוח?"}</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block">
                תופק בריווחית תעודה ל{orderNumberLabel(order.number) || "הזמנה"} של {view.customerName} (קוד{" "}
                {documentCustomerCode(view) ?? "—"}){order.branch ? `, סניף ${order.branch.name},` : null} לתאריך{" "}
                {formatLongDate(orderDate(order))}: {view.itemsCount} מוצרים, {formatPrice(view.total)} לפני מע״מ.
              </span>
              {issueProblem ? <span className="mt-1.5 block text-destructive">{issueProblem}</span> : null}
              {/* החלטה 46: עד שעת הסגירה הלקוח עוד יכול לשנות — התעודה נועלת את ההזמנה בפניו. */}
              {isCutoffPassed(orderDate(order)) ? null : (
                <span className="mt-1.5 block font-semibold text-destructive">
                  שעת הסגירה ({formatCutoff(orderDate(order))}) עוד לא עברה — הלקוח עדיין יכול לשנות את
                  ההזמנה. הפקת התעודה תנעל אותה בפניו.
                </span>
              )}
              {issuedDoc ? (
                <span className="mt-1.5 block">
                  התעודה הקודמת ({issuedDoc.number}) לא מתבטלת אוטומטית — יש לבטל אותה ידנית בריווחית.
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogCancel>חזרה</AlertDialogCancel>
            <AlertDialogAction disabled={!!issueProblem} onClick={issue}>
              {issuedDoc ? "הפקת תעודה חדשה" : "הפקת תעודה"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>לבטל את ההזמנה?</AlertDialogTitle>
            <AlertDialogDescription>
              ההזמנה של {view.customerName} לתאריך {formatLongDate(orderDate(order))} תסומן כמבוטלת ולא תיכלל
              בדוחות. הלקוח יראה את הביטול.
              {order.recurringId ? (
                <span className="mt-1.5 block font-semibold text-foreground">
                  הביטול חל רק על התאריך הזה. כדי להפסיק את כל האספקות יש לבטל את ההזמנה הקבועה עצמה.
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogCancel>חזרה</AlertDialogCancel>
            <AlertDialogAction onClick={doCancel}>ביטול ההזמנה</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editing ? (
        <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
          <div className="mx-auto flex max-w-5xl gap-2.5">
            <Button variant="secondary" size="lg" className="font-semibold" disabled={working} onClick={() => setEditing(false)}>
              ביטול העריכה
            </Button>
            <Button size="lg" className="flex-1 md:flex-initial md:w-auto" loading={working} onClick={promptSave}>
              שמירת השינויים
            </Button>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
