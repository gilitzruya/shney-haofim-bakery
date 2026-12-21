import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { AppHeader } from "@/components/app/app-header";
import { AppShell, PageTitleBar, Section } from "@/components/app/app-shell";
import { Button } from "@/components/app/button";
import { Card, EmptyState } from "@/components/app/card";
import { BranchPicker, FormField, TextArea } from "@/components/app/form-controls";
import { Modal } from "@/components/app/modal";
import { ProductPlaceholder, QuantityStepper } from "@/components/app/product-card";
import { DateCalendar } from "@/components/app/date-calendar";
import { RecentProductsSuggestions } from "@/components/app/recent-products";

import { findProduct, type Product, type RoundId } from "@/data/catalog";
import { useCatalog } from "@/hooks/use-catalog";
import { activeBranches, useMyCustomer, useMyPrices } from "@/hooks/use-customers";
import { useServerClock } from "@/hooks/use-server-clock";
import {
  useApplyOrderEdit,
  useCartOrder,
  useConfirmOrder,
  useDiscardCart,
  useMyOrders,
  useOrder,
  useSetCartDateRound,
  useSetCartNote,
  useUpsertCartLine,
  type Order,
} from "@/hooks/use-orders";
import { useCreateRecurring, useUpdateRecurringLines } from "@/hooks/use-recurring";
import { priceFor } from "@/lib/admin/pricing";
import { formatCutoff, israelNow, isCutoffPassed } from "@/lib/cutoff";
import { errorMessage } from "@/lib/error-message";
import { formatDate, formatPrice, formatQty, orderNumberLabel, weekdaysLabel } from "@/lib/format";
import { recentlyOrderedProductIds } from "@/lib/recent-products";
import { linesFromQuantities, useRecurringDraft } from "@/store/recurring-draft";

export const Route = createFileRoute("/summary")({
  // מזהה הזמנה מפורש — נדרש כשמגיעים לכאן מזרימת ההעתקה (catalog.tsx), שכבר קבעה
  // תאריך לעגלה לפני הניווט; ברגע שיש תאריך, useCartOrder (המסונן ל-delivery_date is
  // null) כבר לא מוצא אותה, אז אי אפשר לסמוך על הגילוי האוטומטי בזרימה הזו.
  validateSearch: (search: Record<string, unknown>): { order?: string } =>
    typeof search["order"] === "string" ? { order: search["order"] } : {},
  head: () => ({
    meta: [
      { title: "סיכום הזמנה — מאפיית שני האופים" },
      { name: "description", content: "בדיקה ואישור סופי של פריטי ההזמנה והמועד." },
      { property: "og:title", content: "סיכום הזמנה — מאפיית שני האופים" },
      { property: "og:description", content: "בדקו את הפריטים ואשרו את ההזמנה." },
    ],
  }),
  component: SummaryPage,
});

/** אותו פיצול כמו `catalog.tsx`: אם יש `draft` פעיל ב-wizard הקבוע — זו זרימת הזמנה קבועה. */
function SummaryPage() {
  const { draft } = useRecurringDraft();
  return draft ? <RecurringSummaryPage /> : <OrderSummaryPage />;
}

/** ה-stepper של השורה + כפתור הסרה בלחיצה אחת לידו (חשוב אחרי שכפול הזמנה קודמת, כשהכמויות
 * גדולות ו-"−" עד 0 מייגע). בטלפון הכפתור יורד מתחת ל-stepper — באותה שורה הוא מכווץ את
 * עמודת הטקסט עד ששם המוצר נחתך לגמרי. */
function LineQtyControls({
  productName,
  onRemove,
  children,
}: {
  productName: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5 md:flex-row md:items-start md:gap-2">
      {children}
      <button
        type="button"
        aria-label={`הסרת ${productName} מההזמנה`}
        onClick={onRemove}
        className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] border border-border bg-card text-destructive"
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* מצב קבוע — שמירה חד-פעמית ל-DB בסוף ה-wizard (create/edit).             */
/* ---------------------------------------------------------------------- */

function RecurringSummaryPage() {
  const navigate = useNavigate();
  const { draft, bumpQty, setQty, clear } = useRecurringDraft();
  const { auth } = Route.useRouteContext();
  const myPrices = useMyPrices();
  const createRecurring = useCreateRecurring();
  const updateLines = useUpdateRecurringLines();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!draft) {
    return (
      <AppShell
        topBar={
          <AppHeader>
            <PageTitleBar title="סיכום ההזמנה" backTo="/" />
          </AppHeader>
        }
      >
        <Section className="pb-10">
          <EmptyState
            title="אין הזמנה פעילה"
            description="התחילו הזמנה חדשה כדי לראות כאן סיכום."
            action={<Button onClick={() => navigate({ to: "/catalog", search: { copy: 1 } as never })}>הזמנה חדשה</Button>}
          />
        </Section>
      </AppShell>
    );
  }

  const lines = linesFromQuantities(draft.quantities);
  const total = lines.reduce((sum, l) => {
    const product = findProduct(l.productId);
    return product ? sum + priceFor(product, myPrices) * l.qty : sum;
  }, 0);

  const confirm = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (draft.mode === "recurring_edit" && draft.recurringId) {
        await updateLines.mutateAsync({ id: draft.recurringId, lines });
        toast.success("רשימת המוצרים עודכנה");
        clear();
        navigate({ to: "/recurring/$recurringId", params: { recurringId: draft.recurringId } });
        return;
      }
      if (!auth?.customerId) return;
      await createRecurring.mutateAsync({
        customerId: auth.customerId,
        branchId: draft.branchId ?? null,
        name: draft.name?.trim() || "הזמנה קבועה",
        weekdays: draft.weekdays ?? [],
        round: draft.round,
        startDate: draft.startDate ?? null,
        note: draft.note,
        lines,
      });
      toast.success("ההזמנה הקבועה נשמרה");
      clear();
      navigate({ to: "/recurring" });
    } catch (err) {
      toast.error(errorMessage(err, "שמירת ההזמנה הקבועה נכשלה"));
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  };

  return (
    <AppShell
      topBar={
        <AppHeader>
          <PageTitleBar title="סיכום ההזמנה" />
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between border-t border-border px-3.5 py-2 md:px-5">
            <h2 className="text-[15px] font-bold text-foreground">פריטי ההזמנה</h2>
            <button
              type="button"
              onClick={() => navigate({ to: "/catalog" })}
              className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-3.5 py-1.5 text-[12.5px] font-bold text-primary transition-opacity"
            >
              <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M8 3v10M3 8h10" />
              </svg>
              הוספת מוצרים
            </button>
          </div>
        </AppHeader>
      }
    >
      <Section className="pb-28">
        <div className="mt-1 rounded-xl border border-primary/30 bg-primary-soft px-3.5 py-2.5">
          <div className="text-[13.5px] font-semibold text-foreground">{draft.name || "הזמנה קבועה"}</div>
          {draft.weekdays?.length ? (
            <div className="mt-1 text-[12px] text-muted-foreground">{weekdaysLabel(draft.weekdays)}</div>
          ) : null}
        </div>

        <div className="mt-2 mb-2" />
        <div className="flex flex-col gap-2">
          {lines.length === 0 ? (
            <EmptyState title="לא נבחרו מוצרים" description="חזרו לקטלוג כדי להוסיף פריטים." />
          ) : (
            lines.map((line) => {
              const product = findProduct(line.productId);
              if (!product) return null;
              const unitPrice = priceFor(product, myPrices);
              return (
                <Card key={line.productId} className="flex items-center gap-2.5">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      loading="lazy"
                      className="aspect-square size-[56px] shrink-0 rounded-[10px] object-contain"
                    />
                  ) : (
                    <ProductPlaceholder className="size-[56px]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold text-foreground">{product.name}</div>
                    <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                      קוד פריט: <span className="font-semibold text-foreground">{product.sku ?? product.id}</span>
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                      {formatQty(line.qty, product.unit)} × {formatPrice(unitPrice)} ={" "}
                      <span className="font-semibold text-foreground">
                        {formatPrice(unitPrice * line.qty)}
                      </span>
                    </div>
                  </div>
                  <LineQtyControls productName={product.name} onRemove={() => setQty(product.id, 0)}>
                    <QuantityStepper
                      product={product}
                      qty={line.qty}
                      compact
                      onChange={(delta) => bumpQty(product.id, delta)}
                      onSetQty={(qty) => setQty(product.id, qty)}
                    />
                  </LineQtyControls>
                </Card>
              );
            })
          )}
        </div>

        <Card className="mt-4 bg-card-muted">
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-bold text-foreground">סה״כ לתשלום <span className="text-[11px] font-normal text-muted-foreground">(לפני מע״מ)</span></span>
            <span className="text-[19px] font-bold text-foreground">{formatPrice(total)}</span>
          </div>
        </Card>

        <button
          type="button"
          onClick={() => {
            clear();
            navigate({ to: "/catalog", search: { copy: 1 } as never });
          }}
          className="mt-3 w-full rounded-xl border border-border bg-transparent py-2.5 text-[12.5px] font-semibold text-muted-foreground"
        >
          ביטול ההזמנה
        </button>
      </Section>

      <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
        <div className="mx-auto flex max-w-5xl gap-2.5 md:justify-center">
          <Button variant="secondary" size="lg" className="font-semibold" onClick={() => navigate({ to: "/catalog" })}>
            עריכת מוצרים
          </Button>
          <Button size="lg" className="flex-1 md:w-[260px] md:flex-none" disabled={lines.length === 0} onClick={() => setConfirming(true)}>
            שמירת ההזמנה הקבועה
          </Button>
        </div>
      </div>

      <Modal
        open={confirming}
        title="לשמור את ההזמנה הקבועה?"
        description="ההזמנה תישלח למאפייה בכל אחד מימי האספקה שנבחרו."
        confirmLabel="אישור"
        loading={saving}
        onConfirm={() => void confirm()}
        onClose={() => setConfirming(false)}
      />
    </AppShell>
  );
}

/* ---------------------------------------------------------------------- */
/* הזמנה חד-פעמית — DB-backed.                                             */
/* ---------------------------------------------------------------------- */

/** ההזמנה המאושרת של הלקוח ליום+סבב+סניף, שאליה המוצרים יתווספו (החלטה 46) — כמו
 * `fn_find_merge_target` בשרת, שמכריע בפועל: לא מהזמנה קבועה, לא ההזמנה שעורכים. */
function findMergeTarget(
  orders: Order[],
  date: string,
  round: RoundId,
  branchId: string | null,
  excludeIds: (string | null)[],
): Order | undefined {
  return orders
    .filter(
      (o) =>
        o.status === "approved" &&
        o.source !== "recurring" &&
        o.date === date &&
        o.round === round &&
        (o.branch?.id ?? null) === branchId &&
        !excludeIds.includes(o.id),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
}

/** מוצרים שנמצאים בשתי ההזמנות — הכמויות יתחברו (הוחלט 14.12), ומציגים את זה מראש. */
function MergedQuantities({ target, lines }: { target: Order; lines: Order["lines"] }) {
  const shared = lines.flatMap((line) => {
    const existing = target.lines.find((l) => l.productId === line.productId);
    return existing ? [{ line, existing }] : [];
  });
  if (shared.length === 0) return null;
  return (
    <div className="space-y-1 text-[12.5px] text-muted-foreground">
      <div className="font-semibold text-foreground">מוצרים שכבר בהזמנה — הכמויות יתחברו:</div>
      {shared.map(({ line, existing }) => (
        <div key={line.productId}>
          {line.productName}: {formatQty(existing.qty, existing.unit)} + {formatQty(line.qty, line.unit)} ={" "}
          <span className="font-semibold text-foreground">{formatQty(existing.qty + line.qty, line.unit)}</span>
        </div>
      ))}
    </div>
  );
}


function OrderSummaryPage() {
  useServerClock();
  const navigate = useNavigate();
  const { order: explicitOrderId } = Route.useSearch();
  const { cart, isLoading: cartLoading } = useCartOrder();
  const { customer } = useMyCustomer();
  const upsertLine = useUpsertCartLine();
  const setNote = useSetCartNote();
  const discardCart = useDiscardCart();
  const setDateRound = useSetCartDateRound();
  const confirmOrder = useConfirmOrder();
  const applyEdit = useApplyOrderEdit();
  const { auth } = Route.useRouteContext();
  const { orders: myOrders } = useMyOrders();
  const myPrices = useMyPrices();
  // הקטלוג החי (בלי מוצרים מחוקים). עד שנטען לא מסמנים שום שורה כלא זמינה.
  const { categories: liveCatalog, isLoading: catalogLoading } = useCatalog();
  const liveProducts = useMemo(
    () => new Map(liveCatalog.flatMap((c) => c.products).map((p) => [p.id, p])),
    [liveCatalog],
  );

  // העגלה נמצאת דרך useCartOrder (מסונן ל-delivery_date is null) — אבל ברגע שבוחרים
  // תאריך בשלב "date" (למטה), או כשמגיעים לכאן כבר עם תאריך קבוע מזרימת ההעתקה
  // (?order=), היא כבר לא מתאימה לאותה שאילתה. שומרים את המזהה בנפרד ועוברים ל-useOrder
  // (לא תלוי בתאריך) כדי לא "לאבד" את ההזמנה. מזהה מפורש (?order=) גובר תמיד — אחרת
  // עגלה אחרת בלי תאריך הייתה מחליפה את ההזמנה שהלקוח עובד עליה.
  const [orderId, setOrderId] = useState<string | null>(explicitOrderId ?? null);
  useEffect(() => {
    if (!orderId && cart?.id) setOrderId(cart.id);
  }, [cart?.id, orderId]);
  const { order, isLoading: orderLoading } = useOrder(orderId ?? undefined);
  const isLoading = cartLoading || (!!orderId && orderLoading);
  // טיוטת עותק של הזמנה מאושרת (החלטה 46) — אותו מסך, ובסוף "שמירת השינויים" על ההזמנה המקורית.
  const { order: editedOrder } = useOrder(order?.editOfOrderId ?? undefined);
  const isEdit = !!order?.editOfOrderId;

  const [note, setNoteLocal] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [step, setStep] = useState<"review" | "date">("review");
  const [pickDate, setPickDate] = useState<string | null>(null);
  const [pickRound, setPickRound] = useState<RoundId>("morning");
  const [pickBranch, setPickBranch] = useState<string | null>(null);

  // הזמנה שכבר אינה טיוטה (אושרה/בוטלה/הושלמה) לא נערכת מכאן — למשל "חזרה" בדפדפן אחרי
  // אישור, או קישור ישן. מעבירים לדף ההזמנה במקום להציג כפתורי עריכה שהשרת ידחה בשקט.
  // בזמן אישור (submitting) לא מנווטים: confirm() מנווט בעצמו, ושני ניווטים ייצרו כניסה כפולה.
  const orderStatus = order?.status;
  const settledOrderId = order?.id;
  useEffect(() => {
    if (submitting || !settledOrderId || !orderStatus || orderStatus === "draft") return;
    void navigate({ to: "/orders/$orderId", params: { orderId: settledOrderId }, replace: true });
  }, [submitting, settledOrderId, orderStatus, navigate]);

  if (!isLoading && !order) {
    return (
      <AppShell
        topBar={
          <AppHeader>
            <PageTitleBar title="סיכום ההזמנה" backTo="/" />
          </AppHeader>
        }
      >
        <Section className="pb-10">
          <EmptyState
            title="אין הזמנה פעילה"
            description="התחילו הזמנה חדשה כדי לראות כאן סיכום."
            action={<Button onClick={() => navigate({ to: "/catalog", search: { copy: 1 } as never })}>הזמנה חדשה</Button>}
          />
        </Section>
      </AppShell>
    );
  }

  if (!order) {
    return (
      <AppShell
        topBar={
          <AppHeader>
            <PageTitleBar title="סיכום ההזמנה" backTo="/" />
          </AppHeader>
        }
      />
    );
  }

  const lines = order.lines;
  const total = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  // שורה שהמוצר שלה נמחק מהקטלוג או סומן כלא זמין — השרת ידחה את כל ההזמנה בגללה
  // (rpc_confirm_order), אז מסמנים אותה ולא ממשיכים לבחירת מועד עד שהיא מוסרת.
  const isLineUnavailable = (productId: string) => {
    if (catalogLoading || liveProducts.size === 0) return false;
    const product = liveProducts.get(productId);
    return !product || !product.available;
  };
  const hasUnavailable = lines.some((l) => isLineUnavailable(l.productId));
  // רק מוצרים שעדיין בקטלוג וזמינים — מוצר שנמחק או סומן כלא זמין לא מוצע.
  const inOrder = new Set(lines.map((l) => l.productId));
  const suggestions = recentlyOrderedProductIds(myOrders, order.id).flatMap((id): Product[] => {
    const product = liveProducts.get(id);
    return !inOrder.has(id) && product?.available ? [{ ...product, price: priceFor(product, myPrices) }] : [];
  });
  const noteValue = note ?? order.note ?? "";
  const askRound = !!customer?.allowedRounds.includes("noon");
  // לקוח עם סניפים חייב לבחור סניף (החלטה 25, נאכף גם בשרת); בלי סניפים — לא מוצג כלום.
  const branches = activeBranches(customer);
  const askBranch = branches.length > 0;
  const pickedBranchName = branches.find((b) => b.id === pickBranch)?.name;

  const setQty = (productId: string, qty: number) => {
    const line = lines.find((l) => l.productId === productId);
    if (!line || !auth?.customerId) return;
    upsertLine.mutate(
      {
        customerId: auth.customerId,
        line: { ...line, qty },
        orderId: order.id,
      },
      { onError: () => toast.error("עדכון ההזמנה נכשל") },
    );
  };

  const addSuggestion = (product: Product, qty: number) => {
    if (!auth?.customerId || qty <= 0) return;
    upsertLine.mutate(
      {
        customerId: auth.customerId,
        line: {
          productId: product.id,
          productName: product.name,
          sku: product.sku ?? null,
          unit: product.unit,
          qty,
          unitPrice: product.price,
        },
        orderId: order.id,
      },
      { onError: () => toast.error("עדכון ההזמנה נכשל") },
    );
  };

  const editOfOrderId = order.editOfOrderId;
  const backToEditedOrder = () => {
    if (editOfOrderId) void navigate({ to: "/orders/$orderId", params: { orderId: editOfOrderId }, replace: true });
  };

  // בעריכה: "ביטול השינויים" — העותק נמחק וחוזרים להזמנה כפי שהייתה.
  const doDiscard = () => {
    discardCart.mutate(order.id, {
      onSuccess: () => (isEdit ? backToEditedOrder() : navigate({ to: "/catalog", search: { copy: 1 } as never })),
    });
  };

  const confirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await setNote.mutateAsync({ orderId: order.id, note: noteValue });
      // המזהה שהשרת מחזיר הוא ההזמנה שבה המוצרים נמצאים בסוף — גם כשנוספו להזמנה קיימת ליום.
      const resultId = isEdit ? await applyEdit.mutateAsync(order.id) : await confirmOrder.mutateAsync(order.id);
      setConfirming(false);
      const mergedIntoExisting = isEdit ? resultId !== editOfOrderId : resultId !== order.id;
      if (auth?.isDemo && !isEdit) {
        toast.success("הזמנת ההדגמה נקלטה בהצלחה", {
          description: "זוהי הזמנה לצורכי הדגמה בלבד. ההזמנה לא תיכלל בדוחות התפעוליים ובהפקת מסמכים.",
        });
      } else if (mergedIntoExisting) {
        toast.success("המוצרים נוספו להזמנה הקיימת ליום הזה");
      } else {
        toast.success(isEdit ? "השינויים נשמרו" : "ההזמנה אושרה ונשלחה למאפייה");
      }
      navigate({ to: "/orders/$orderId", params: { orderId: resultId } });
    } catch (err) {
      setConfirming(false);
      const message = errorMessage(err, isEdit ? "שמירת השינויים נכשלה" : "אישור ההזמנה נכשל");
      // ההזמנה השתנתה מאז שהעותק נפתח (למשל בעל המאפייה ערך אותה) — העותק כבר לא רלוונטי.
      if (isEdit && message.includes("פתחו את העריכה מחדש")) {
        toast.error(message);
        doDiscard();
        return;
      }
      setBlocked(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (step === "date") {
    const now = israelNow();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const maxDate = new Date(today.getFullYear(), today.getMonth() + 2, today.getDate());
    const pickedRound: RoundId = askRound ? pickRound : "morning";
    const pickedBranchId = askBranch ? pickBranch : null;
    const mergeTarget = pickDate
      ? findMergeTarget(myOrders, pickDate, pickedRound, pickedBranchId, [order.id, editOfOrderId])
      : undefined;

    return (
      <AppShell
        topBar={
          <AppHeader>
            <PageTitleBar title="מועד האספקה" onBack={() => setStep("review")} />
          </AppHeader>
        }
      >
        <Section className="pb-28">
          {askBranch ? (
            <div className="mt-4">
              <BranchPicker branches={branches} value={pickBranch} onChange={setPickBranch} />
            </div>
          ) : null}

          <h2 className="mt-4 mb-2 text-[15px] font-bold text-foreground">בחירת מועד אספקה</h2>
          <DateCalendar
            value={pickDate}
            onSelect={setPickDate}
            isEnabled={(iso, d) =>
              d.getTime() > today.getTime() &&
              d.getTime() <= maxDate.getTime() &&
              d.getDay() !== 6 &&
              !isCutoffPassed(iso)
            }
          />

          {pickDate ? (
            <div className="mt-4 rounded-xl border border-border bg-card-muted p-3.5 text-[12.5px] text-muted-foreground">
              האספקה תתבצע ביום {formatDate(pickDate)}. ניתן לשנות או לבטל את ההזמנה עד {formatCutoff(pickDate)}.
            </div>
          ) : null}

          {mergeTarget ? (
            <div className="mt-3 rounded-xl border border-primary/30 bg-primary-soft p-3.5 text-[12.5px] font-semibold text-foreground">
              {mergeTarget.customerEditLock === "document"
                ? `ל${orderNumberLabel(mergeTarget.number)} ליום הזה כבר הופקה תעודת משלוח. לתוספות יש לפנות למאפייה.`
                : `כבר יש לך ${orderNumberLabel(mergeTarget.number)} ליום הזה — המוצרים יתווספו אליה.`}
            </div>
          ) : null}

          {askRound ? (
            <div className="mt-4 flex flex-col gap-2">
              <div className="text-[12px] font-semibold text-muted-foreground">סבב אספקה</div>
              <div className="flex gap-2">
                {(["morning", "noon"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setPickRound(r)}
                    className={`flex-1 rounded-xl border px-3.5 py-3 text-[13.5px] font-semibold ${
                      pickRound === r ? "border-[1.5px] border-primary bg-primary-soft text-foreground" : "border-border bg-card text-foreground"
                    }`}
                  >
                    {r === "morning" ? "סבב ראשון" : "סבב שני"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </Section>

        <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
          <div className="mx-auto flex max-w-5xl gap-2.5 md:justify-center">
            <Button variant="secondary" size="lg" className="font-semibold" onClick={() => setStep("review")}>
              חזרה לסיכום
            </Button>
            <Button
              size="lg"
              className="flex-1 md:w-[260px] md:flex-none"
              disabled={!pickDate || (askBranch && !pickBranch)}
              onClick={() => {
                if (!pickDate || (askBranch && !pickBranch)) return;
                if (isCutoffPassed(pickDate)) {
                  setBlocked(`ההזמנות ל${formatDate(pickDate)} נסגרו ב${formatCutoff(pickDate)}. יש לבחור מועד אחר.`);
                  return;
                }
                // השרת חוסם בכל מקרה — כאן רק חוסכים ללקוח את הניסיון.
                if (mergeTarget?.customerEditLock === "document") {
                  setBlocked(
                    `ל${orderNumberLabel(mergeTarget.number)} ליום הזה כבר הופקה תעודת משלוח. לתוספות יש לפנות למאפייה.`,
                  );
                  return;
                }
                setDateRound.mutate(
                  {
                    orderId: order.id,
                    date: pickDate,
                    round: pickedRound,
                    branchId: pickedBranchId,
                  },
                  { onSuccess: () => setConfirming(true) },
                );
              }}
            >
              {isEdit ? "שמירת השינויים" : "אישור ההזמנה"}
            </Button>
          </div>
        </div>

        <Modal
          open={confirming}
          title={isEdit ? "לשמור את השינויים?" : "לאשר את ההזמנה?"}
          description={`סה״כ ${formatPrice(total)} (לפני מע״מ)${pickDate ? ` · ${formatDate(pickDate)}` : ""}${
            askBranch && pickedBranchName ? ` · סניף ${pickedBranchName}` : ""
          }${mergeTarget ? ` · המוצרים יתווספו ל${orderNumberLabel(mergeTarget.number)} שכבר קיימת ליום הזה` : ""}`}
          confirmLabel={isEdit ? "שמירה" : "אישור"}
          loading={submitting}
          onConfirm={() => void confirm()}
          onClose={() => setConfirming(false)}
        >
          {mergeTarget ? <MergedQuantities target={mergeTarget} lines={lines} /> : null}
        </Modal>

        <Modal
          open={blocked !== null}
          title={isEdit ? "לא ניתן לשמור את השינויים" : "לא ניתן לאשר את ההזמנה"}
          description={blocked ?? undefined}
          onClose={() => setBlocked(null)}
        >
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              לבירור אפשרויות חריגות, פנו לבעל המאפייה דרך דף יצירת הקשר.
            </p>
            <Button variant="primary" className="w-full font-semibold" onClick={() => navigate({ to: "/contact" })}>
              לדף יצירת הקשר
            </Button>
          </div>
        </Modal>
      </AppShell>
    );
  }

  return (
    <AppShell
      topBar={
        <AppHeader>
          <PageTitleBar
            title={isEdit ? `עריכת ${editedOrder ? orderNumberLabel(editedOrder.number) : "הזמנה"}` : "סיכום ההזמנה"}
          />
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between border-t border-border px-3.5 py-2 md:px-5">
            <h2 className="text-[15px] font-bold text-foreground">פריטי ההזמנה</h2>
            <button
              type="button"
              onClick={() => navigate({ to: "/catalog", search: { order: order.id } as never })}
              className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-3.5 py-1.5 text-[12.5px] font-bold text-primary transition-opacity"
            >
              <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M8 3v10M3 8h10" />
              </svg>
              הוספת מוצרים
            </button>
          </div>
        </AppHeader>
      }
    >
      <Section className="pb-28">
        <div className="mt-2 mb-2" />
        {hasUnavailable ? (
          <Card className="mb-2 text-[13px] font-semibold text-destructive">
            יש בהזמנה מוצרים שכבר לא זמינים. יש להסיר אותם כדי להמשיך לאישור ההזמנה.
          </Card>
        ) : null}
        <div className="flex flex-col gap-2">
          {lines.length === 0 ? (
            <EmptyState title="לא נבחרו מוצרים" description="חזרו לקטלוג כדי להוסיף פריטים." />
          ) : (
            lines.map((line) => (
              <Card key={line.productId} className="flex items-center gap-2.5">
                {findProduct(line.productId)?.imageUrl ? (
                  <img
                    src={findProduct(line.productId)?.imageUrl}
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
                  {isLineUnavailable(line.productId) ? (
                    <div className="mt-1 text-[12px] font-semibold text-destructive">
                      המוצר כבר לא זמין — יש להסיר אותו מההזמנה
                    </div>
                  ) : null}
                </div>
                <LineQtyControls productName={line.productName} onRemove={() => setQty(line.productId, 0)}>
                  <QuantityStepper
                    product={{ unit: line.unit }}
                    qty={line.qty}
                    compact
                    onChange={(delta) => setQty(line.productId, Math.max(0, line.qty + delta))}
                    onSetQty={(qty) => setQty(line.productId, qty)}
                  />
                </LineQtyControls>
              </Card>
            ))
          )}
        </div>

        <RecentProductsSuggestions title="מוצרים שהזמנת לאחרונה" products={suggestions} onAdd={addSuggestion} />

        <div className="mt-4">
          <FormField label="הערה למאפייה (אופציונלי)">
            <TextArea
              value={noteValue}
              onChange={(e) => setNoteLocal(e.target.value)}
              onBlur={() => void setNote.mutateAsync({ orderId: order.id, note: noteValue })}
              placeholder="לדוגמה: לפרוס את הלחמים, לארוז בנפרד…"
            />
          </FormField>
        </div>

        <Card className="mt-4 bg-card-muted">
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-bold text-foreground">סה״כ לתשלום <span className="text-[11px] font-normal text-muted-foreground">(לפני מע״מ)</span></span>
            <span className="text-[19px] font-bold text-foreground">{formatPrice(total)}</span>
          </div>
        </Card>

        <button
          type="button"
          onClick={doDiscard}
          className="mt-3 w-full rounded-xl border border-border bg-transparent py-2.5 text-[12.5px] font-semibold text-muted-foreground"
        >
          {isEdit ? "ביטול השינויים" : "ביטול ההזמנה"}
        </button>
      </Section>

      <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
        <div className="mx-auto flex max-w-5xl gap-2.5 md:justify-center">
          <Button variant="secondary" size="lg" className="font-semibold" onClick={() => navigate({ to: "/catalog", search: { order: order.id } as never })}>
            עריכת מוצרים
          </Button>
          <Button
            size="lg"
            className="flex-1 md:w-[260px] md:flex-none"
            disabled={lines.length === 0 || hasUnavailable}
            onClick={() => {
              setPickDate(order.date);
              setPickRound(order.round);
              // סניף שכבר נבחר (וגם עדיין פעיל) נשמר; סניף יחיד נבחר מראש; אחרת — בחירה מפורשת.
              setPickBranch(
                branches.some((b) => b.id === order.branch?.id)
                  ? (order.branch?.id ?? null)
                  : branches.length === 1
                    ? (branches[0]?.id ?? null)
                    : null,
              );
              setStep("date");
            }}
          >
            {isEdit ? "שמירת השינויים" : "אישור ההזמנה"}
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
