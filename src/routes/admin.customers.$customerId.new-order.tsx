import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { MapPin, Phone, Plus, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { DeleteDraftDialog } from "@/components/admin/delete-draft-dialog";
import { OrderLinesEditor, RoundPicker } from "@/components/admin/order-lines-editor";
import { OrderProductPicker } from "@/components/admin/order-product-picker";
import { SameDayOrderNotice } from "@/components/admin/same-day-order-notice";
import { PageTitleBar, Section } from "@/components/app/app-shell";
import { Button } from "@/components/app/button";
import { Card, EmptyState } from "@/components/app/card";
import { RecentProductsSuggestions } from "@/components/app/recent-products";
import { BranchPicker, FormField, TextArea, TextInput, WeekdayChips } from "@/components/app/form-controls";
import { findProduct, ROUNDS, WEEKDAY_LABELS, type Product } from "@/data/catalog";
import type { RoundId } from "@/data/catalog";
import { activeBranches, useCustomer, useCustomerPriceMap } from "@/hooks/use-customers";
import { useCatalog } from "@/hooks/use-catalog";
import {
  skippedCopyMessage,
  useAdminAddToOrder,
  useAdminCreateOrder,
  useCustomerOrders,
  useOrder,
} from "@/hooks/use-orders";
import { useSameDayOrder } from "@/hooks/use-same-day-order";
import { useCreateRecurring } from "@/hooks/use-recurring";
import {
  useAdminOrderDrafts,
  useDeleteAdminOrderDraft,
  useSaveAdminOrderDraft,
  type AdminDraftPayload,
} from "@/hooks/use-admin-drafts";
import { errorMessage } from "@/lib/error-message";
import { isoFromToday, tomorrowIso } from "@/lib/admin/dates";
import { priceFor } from "@/lib/admin/pricing";
import {
  clampQty,
  formatIsraelDayTime,
  formatLongDate,
  formatPhone,
  formatPrice,
  orderNumberLabel,
} from "@/lib/format";
import { recentlyOrderedProductIds } from "@/lib/recent-products";

/** מצב המסך כטיוטה (החלטה 34): רק השדות של סוג ההזמנה. אותה פונקציה בשמירה ובשחזור, כדי
 *  שההשוואה "השתנה מאז השמירה" תהיה מדויקת. */
function draftPayload(values: {
  isRecurring: boolean;
  date: string;
  round: RoundId | null;
  branchId: string | null;
  note: string;
  name: string;
  weekdays: number[];
  quantities: Record<string, number>;
}): AdminDraftPayload {
  return {
    ...(values.isRecurring ? { name: values.name, weekdays: values.weekdays } : { date: values.date }),
    ...(values.round ? { round: values.round } : {}),
    ...(values.branchId ? { branchId: values.branchId } : {}),
    note: values.note,
    quantities: values.quantities,
  };
}

export const Route = createFileRoute("/admin/customers/$customerId/new-order")({
  // copyFrom — שכפול הזמנה קיימת של הלקוח: המוצרים, הכמויות, הסניף והסבב ממולאים ממנה.
  validateSearch: (search: Record<string, unknown>): { type: "onetime" | "recurring"; copyFrom?: string } => ({
    type: search["type"] === "recurring" ? "recurring" : "onetime",
    ...(typeof search["copyFrom"] === "string" ? { copyFrom: search["copyFrom"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "הזמנה בשם לקוח — ניהול המאפייה" },
      { name: "description", content: "יצירת הזמנה עבור לקוח של המאפייה לפי הרשאות הסבב והמחירים המיוחדים שלו." },
      { property: "og:title", content: "הזמנה בשם לקוח — ניהול המאפייה" },
      { property: "og:description", content: "יצירת הזמנה עבור לקוח לפי המחירים המיוחדים שלו." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewCustomerOrderPage,
});

function NewCustomerOrderPage() {
  const { customerId } = useParams({ from: "/admin/customers/$customerId/new-order" });
  const { type, copyFrom } = Route.useSearch();
  const isRecurring = type === "recurring";
  const createRecurring = useCreateRecurring();
  const { customer, isLoading } = useCustomer(customerId);
  const hydrated = !isLoading;
  const priceMap = useCustomerPriceMap(customerId);
  const createOrder = useAdminCreateOrder();
  const addToOrder = useAdminAddToOrder();
  const { auth } = Route.useRouteContext();
  const navigate = useNavigate();

  const [date, setDate] = useState(() => tomorrowIso());
  const [round, setRound] = useState<RoundId | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [recName, setRecName] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [branchId, setBranchId] = useState<string | null>(null);
  // הערת ההזמנה — מודפסת בדף הליקוט ונכנסת להערות תעודת המשלוח, כמו הערה שהלקוח כותב בסיכום.
  const [note, setNote] = useState("");

  // טיוטת ניהול (החלטה 34): נשמרת אוטומטית תוך כדי עבודה, כדי שאפשר יהיה לצאת באמצע ולחזור
  // מכרטיס הלקוח או מדף הבית. נמחקת כשההזמנה נוצרת.
  const kind = isRecurring ? "recurring" : "onetime";
  const { drafts, isFetched: draftsFetched } = useAdminOrderDrafts(customerId);
  const draft = drafts.find((d) => d.kind === kind);
  const saveDraft = useSaveAdminOrderDraft();
  const deleteDraft = useDeleteAdminOrderDraft();
  // השמירה האוטומטית מתחילה רק אחרי שהוחלט מה נטען למסך (טיוטה קיימת או שכפול) — אחרת מסך
  // ריק היה דורס טיוטה שעוד לא נטענה.
  const [draftReady, setDraftReady] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [confirmDeleteDraft, setConfirmDeleteDraft] = useState(false);
  // התוכן של הטיוטה השמורה ב-DB (null = אין טיוטה) — שומרים רק כשמשהו באמת השתנה.
  const savedDraftKey = useRef<string | null>(null);
  const pendingSave = useRef<(() => void) | null>(null);
  const creating = useRef(false);
  const restoredRef = useRef(false);

  const allowedRounds = useMemo(
    () => ROUNDS.filter((r) => customer?.allowedRounds.includes(r.id)),
    [customer],
  );
  const activeRound = round ?? allowedRounds[0]?.id ?? null;

  // לקוח עם סניפים — בחירת סניף חובה (החלטה 25, נאכף גם בשרת); סניף יחיד נבחר מראש.
  const branches = activeBranches(customer);
  const askBranch = branches.length > 0;
  const activeBranch = branches.find((b) => b.id === branchId) ?? (branches.length === 1 ? branches[0] : undefined);
  const activeBranchId = activeBranch?.id ?? null;

  const lines = useMemo(
    () =>
      Object.entries(quantities)
        .filter(([, qty]) => qty > 0)
        .map(([productId, qty]) => ({ productId, qty })),
    [quantities],
  );

  const total = lines.reduce((sum, l) => {
    const p = findProduct(l.productId);
    return p ? sum + priceFor(p, priceMap) * l.qty : sum;
  }, 0);

  const setQty = (productId: string, qty: number) =>
    setQuantities((q) => {
      const next = { ...q };
      if (qty <= 0) delete next[productId];
      else next[productId] = qty;
      return next;
    });

  // שכפול: ממלאים פעם אחת, אחרי שההזמנה המקורית, הלקוח והקטלוג נטענו. מוצר שנמחק או סומן כלא
  // זמין לא מועתק (השרת היה דוחה בגללו את כל ההזמנה) — ומדווח, כמו בשכפול בצד הלקוח.
  // המחירים לא מועתקים: ההזמנה החדשה מתומחרת לפי המחירון הנוכחי של הלקוח.
  const { order: source } = useOrder(copyFrom);
  const { categories } = useCatalog();
  const copiedRef = useRef(false);
  useEffect(() => {
    if (copiedRef.current || !source || !customer || categories.length === 0 || !draftsFetched) return;
    copiedRef.current = true;
    // שכפול מתחיל הזמנה חדשה: הוא מחליף טיוטה קיימת מאותו סוג (ומזהיר על כך).
    if (draft) {
      savedDraftKey.current = JSON.stringify(draft.payload);
      toast.warning("ללקוח יש טיוטה שלא הסתיימה — ההזמנה המשוכפלת תחליף אותה");
    }
    setDraftReady(true);
    if (source.customerId !== customer.id) return;
    const copied: Record<string, number> = {};
    const skipped: string[] = [];
    for (const line of source.lines) {
      const product = findProduct(line.productId);
      if (product?.available) copied[line.productId] = line.qty;
      else skipped.push(line.productName);
    }
    setQuantities(copied);
    if (source.branch && activeBranches(customer).some((b) => b.id === source.branch?.id)) setBranchId(source.branch.id);
    if (customer.allowedRounds.includes(source.round)) setRound(source.round);
    if (skipped.length > 0) toast.warning(skippedCopyMessage(skipped));
  }, [source, customer, categories, draftsFetched, draft]);

  // שחזור הטיוטה, פעם אחת, אחרי שהלקוח, הקטלוג והטיוטות נטענו. כמו בשכפול: מוצר שנמחק או לא
  // זמין, סניף שהושבת, סבב שכבר לא מורשה ותאריך שעבר — לא משוחזרים.
  useEffect(() => {
    if (restoredRef.current || copyFrom || !draftsFetched || !customer || categories.length === 0) return;
    restoredRef.current = true;
    setDraftReady(true);
    if (!draft) return;
    const p = draft.payload;
    const restored: Record<string, number> = {};
    let skipped = 0;
    for (const [productId, qty] of Object.entries(p.quantities)) {
      if (findProduct(productId)?.available) restored[productId] = qty;
      else skipped += 1;
    }
    const restoredDate = p.date && p.date >= isoFromToday(0) ? p.date : date;
    const restoredRound = p.round && customer.allowedRounds.includes(p.round) ? p.round : null;
    const restoredBranch =
      p.branchId && activeBranches(customer).some((b) => b.id === p.branchId) ? p.branchId : null;
    const restoredWeekdays = (p.weekdays ?? []).filter((d) => d >= 0 && d <= 5);
    setQuantities(restored);
    setDate(restoredDate);
    setRound(restoredRound);
    setBranchId(restoredBranch);
    setNote(p.note ?? "");
    setRecName(p.name ?? "");
    setWeekdays(restoredWeekdays);
    savedDraftKey.current = JSON.stringify(
      draftPayload({
        isRecurring,
        date: restoredDate,
        round: restoredRound,
        branchId: restoredBranch,
        note: p.note ?? "",
        name: p.name ?? "",
        weekdays: restoredWeekdays,
        quantities: restored,
      }),
    );
    setDraftSavedAt(draft.updatedAt);
    toast.success(`הטיוטה מ-${formatIsraelDayTime(draft.updatedAt)} שוחזרה`);
    if (skipped > 0) toast.warning(`${skipped} מוצרים מהטיוטה כבר לא זמינים, ולא שוחזרו`);
  }, [copyFrom, draftsFetched, customer, categories, draft, date, isRecurring]);

  // שמירה אוטומטית כחצי שנייה אחרי השינוי האחרון. מסך שהתרוקן מוחק את הטיוטה. ביציאה מהמסך
  // שומרים מיד את מה שעוד לא נשמר.
  const payload = draftPayload({ isRecurring, date, round, branchId, note, name: recName, weekdays, quantities });
  const payloadKey = JSON.stringify(payload);
  const draftEmpty =
    Object.keys(quantities).length === 0 && !note.trim() && !(isRecurring && (recName.trim() || weekdays.length));
  useEffect(() => {
    if (!draftReady) return;
    const run = () => {
      pendingSave.current = null;
      if (creating.current) return;
      if (draftEmpty) {
        if (savedDraftKey.current === null) return;
        savedDraftKey.current = null;
        setDraftSavedAt(null);
        deleteDraft.mutate({ customerId, kind });
        return;
      }
      if (payloadKey === savedDraftKey.current) return;
      savedDraftKey.current = payloadKey;
      saveDraft.mutate({ customerId, kind, payload }, { onSuccess: () => setDraftSavedAt(new Date().toISOString()) });
    };
    pendingSave.current = run;
    const timer = setTimeout(run, 500);
    return () => clearTimeout(timer);
    // payloadKey מייצג את payload, והמוטציות של TanStack Query יציבות.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftReady, payloadKey, draftEmpty, customerId, kind]);
  useEffect(() => () => pendingSave.current?.(), []);

  // "מוצרים שהלקוח הזמין לאחרונה" (החלטה 27, כמו בסיכום של הלקוח) — רק מוצרים זמינים שלא בהזמנה,
  // במחיר הלקוח. ההזמנה החדשה עוד לא שמורה, כך שאין הזמנה נוכחית להחריג.
  const { views: customerOrders } = useCustomerOrders(customerId);
  const suggestions = recentlyOrderedProductIds(customerOrders.map((v) => v.order)).flatMap((id): Product[] => {
    const product = findProduct(id);
    return !quantities[id] && product?.available ? [{ ...product, price: priceFor(product, priceMap) }] : [];
  });

  // החלטה 47: ללקוח כבר יש הזמנה ליום+סבב+סניף האלה — המנהל בוחר אם לאחד או ליצור נפרדת.
  const sameDay = useSameDayOrder({ customerId, date: date || tomorrowIso(), round: activeRound, branchId: activeBranch?.id ?? null });

  if (!customer) {
    return (
      <AdminShell>
        <Section className="pt-6 pb-10">
          {hydrated ? <EmptyState title="הלקוח לא נמצא" description="אפשר לחזור לרשימת הלקוחות." /> : null}
        </Section>
      </AdminShell>
    );
  }

  const contact = customer.contacts[0];
  const blocked = Boolean(customer.blocked);
  const sameDayOrder = isRecurring ? undefined : sameDay.existing;
  const mergeTarget = sameDay.mergeBlock === null ? sameDayOrder : undefined;

  // מחיקת הטיוטה מהמסך (החלטה 39): בלי עוד שמירות — גם לא השמירה ביציאה מהמסך — ואז חזרה
  // לכרטיס הלקוח.
  const discardDraft = () => {
    setConfirmDeleteDraft(false);
    creating.current = true;
    pendingSave.current = null;
    deleteDraft.mutate(
      { customerId, kind },
      {
        onSuccess: () => {
          toast.success("הטיוטה נמחקה");
          void navigate({ to: "/admin/customers/$customerId", params: { customerId } });
        },
        onError: (e) => {
          creating.current = false;
          toast.error(errorMessage(e, "מחיקת הטיוטה נכשלה"));
        },
      },
    );
  };

  const create = (mergeIntoId?: string) => {
    if (!activeRound || !auth || (askBranch && !activeBranchId)) return;
    // בזמן היצירה אין שמירות טיוטה, ואחרי שהצליחה — הטיוטה נמחקת.
    creating.current = true;
    const created = () => {
      savedDraftKey.current = null;
      deleteDraft.mutate({ customerId, kind });
    };
    const failed = () => {
      creating.current = false;
    };
    if (isRecurring) {
      createRecurring.mutate(
        {
          customerId: customer.id,
          branchId: activeBranchId,
          name: recName.trim() || `הזמנה קבועה — ${customer.name}`,
          weekdays,
          round: activeRound,
          startDate: tomorrowIso(),
          note: note.trim(),
          lines,
        },
        {
          onSuccess: () => {
            created();
            setConfirmCreate(false);
            toast.success("ההזמנה הקבועה נוצרה עבור הלקוח");
            void navigate({ to: "/admin/customers/$customerId", params: { customerId } });
          },
          onError: (err) => {
            failed();
            toast.error(errorMessage(err, "יצירת ההזמנה הקבועה נכשלה"));
          },
        },
      );
      return;
    }
    const orderLines = lines
      .map((l) => {
        const product = findProduct(l.productId);
        if (!product) return null;
        return {
          productId: l.productId,
          productName: product.name,
          sku: product.sku ?? null,
          unit: product.unit,
          qty: l.qty,
          unitPrice: priceFor(product, priceMap),
        };
      })
      .filter((l): l is NonNullable<typeof l> => l !== null);
    const input = {
      customerId: customer.id,
      branchId: activeBranchId,
      date,
      round: activeRound,
      note: note.trim(),
      createdBy: auth.userId,
      lines: orderLines,
    };
    const callbacks = {
      onSuccess: (orderId: string) => {
        created();
        setConfirmCreate(false);
        toast.success(
          mergeIntoId ? "המוצרים נוספו להזמנה הקיימת. הלקוח יראה את השינוי" : "ההזמנה נוצרה. הלקוח יראה אותה אצלו",
        );
        void navigate({ to: "/admin/orders/$orderId", params: { orderId } });
      },
      onError: (err: Error) => {
        failed();
        toast.error(errorMessage(err, mergeIntoId ? "האיחוד נכשל" : "יצירת ההזמנה נכשלה"));
      },
    };
    if (mergeIntoId) addToOrder.mutate({ targetId: mergeIntoId, input }, callbacks);
    else createOrder.mutate(input, callbacks);
  };

  if (adding) {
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
        <PageTitleBar title={customer.name} onBack={() => void navigate({ to: "/admin/customers/$customerId", params: { customerId } })} />

        <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[12px] font-bold text-primary">
          <Sparkles className="size-3.5" />
          {isRecurring ? "הזמנה קבועה בשם הלקוח" : "הזמנה חד-פעמית בשם הלקוח"}
        </div>
        {draftSavedAt ? (
          <div className="mb-2.5 text-[12px] text-muted-foreground">
            טיוטה — נשמרת אוטומטית (נשמרה {formatIsraelDayTime(draftSavedAt)}). אפשר לצאת ולחזור אליה
            מכרטיס הלקוח.{" "}
            <button
              type="button"
              onClick={() => setConfirmDeleteDraft(true)}
              className="font-semibold text-destructive underline"
            >
              מחיקת הטיוטה
            </button>
          </div>
        ) : null}
        {source && source.customerId === customer.id ? (
          <div className="mb-2.5 text-[12px] text-muted-foreground">
            שכפול של {orderNumberLabel(source.number)}
            {source.date ? ` מתאריך ${formatLongDate(source.date)}` : null} — אפשר לשנות תאריך,
            מוצרים וכמויות לפני היצירה.
          </div>
        ) : null}

        {blocked ? (
          <EmptyState
            title="הלקוח חסום"
            description="לא ניתן ליצור הזמנה ללקוח חסום. יש לשחרר את החסימה בכרטיס הלקוח."
          />
        ) : (
          <>
            <Card>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14.5px] font-bold text-heading">
                  {isRecurring
                    ? weekdays.length
                      ? weekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")
                      : "בחרו ימי אספקה"
                    : formatLongDate(date)}
                </span>
                <span className="text-[12px] text-muted-foreground">{lines.length} פריטים</span>
              </div>
              {isRecurring ? (
                <div className="mt-2.5 flex flex-col gap-3">
                  <FormField label="שם ההזמנה הקבועה">
                    <TextInput
                      value={recName}
                      onChange={(e) => setRecName(e.target.value)}
                      placeholder="לדוגמה: אספקת בוקר קבועה"
                    />
                  </FormField>
                  <div className="flex flex-col gap-2">
                    <div className="text-[12px] font-semibold text-muted-foreground">ימי אספקה</div>
                    <WeekdayChips value={weekdays} onChange={setWeekdays} />
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 flex flex-col gap-2">
                  <div className="text-[12px] font-semibold text-muted-foreground">תאריך אספקה</div>
                  <TextInput
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    aria-label="תאריך אספקה"
                  />
                </div>
              )}
              {askBranch ? (
                <div className="mt-3">
                  <BranchPicker branches={branches} value={activeBranchId} onChange={setBranchId} />
                </div>
              ) : null}
              <div className="mt-3">
                <RoundPicker rounds={allowedRounds} value={activeRound} onChange={setRound} />
              </div>
              <div className="mt-3">
                <FormField label="הערה להזמנה">
                  <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="הערות אספקה…" />
                </FormField>
              </div>
              <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3 text-[12px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <MapPin className="size-3.5 shrink-0" />
                  {activeBranch?.address ?? customer.address}
                </span>
                {contact?.phone ? (
                  <span className="flex items-center gap-1.5">
                    <Phone className="size-3.5 shrink-0" />
                    {contact.name ?? ""} · {formatPhone(contact.phone)}
                  </span>
                ) : null}
              </div>
            </Card>

            <div className="mt-4 mb-2 flex flex-col gap-2">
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
              <h2 className="text-[15px] font-bold text-heading">מוצרים בהזמנה</h2>
            </div>

            <OrderLinesEditor lines={lines} priceMap={priceMap} total={total} onSetQty={setQty} />

            {isRecurring ? null : (
              <RecentProductsSuggestions
                title="מוצרים שהלקוח הזמין לאחרונה"
                products={suggestions}
                onAdd={(product, qty) => {
                  if (qty > 0) setQty(product.id, clampQty(product, qty));
                }}
              />
            )}
          </>
        )}
      </Section>

      <DeleteDraftDialog
        target={confirmDeleteDraft ? { customerName: customer.name, kind } : null}
        onClose={() => setConfirmDeleteDraft(false)}
        onConfirm={discardDraft}
      />

      <AlertDialog open={confirmCreate} onOpenChange={setConfirmCreate}>
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isRecurring ? "ליצור הזמנה קבועה בשם הלקוח?" : "ליצור הזמנה חדשה בשם הלקוח?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block">
                {isRecurring
                  ? `תיווצר הזמנה קבועה עבור ${customer.name} בימים ${weekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")}.`
                  : `תיווצר הזמנה חדשה עבור ${customer.name} לתאריך ${formatLongDate(date)}.`}
              </span>
              <span className="mt-1.5 block">
                {lines.length} פריטים · סה״כ {formatPrice(total)}
              </span>
              {activeBranch ? <span className="mt-1.5 block">סניף: {activeBranch.name}</span> : null}
              {note.trim() ? <span className="mt-1.5 block">הערה: {note.trim()}</span> : null}
              <span className="mt-1.5 block">ההזמנה תופיע גם אצל הלקוח.</span>
              {sameDayOrder ? (
                <SameDayOrderNotice
                  existing={sameDayOrder}
                  mergeBlock={sameDay.mergeBlock}
                  issuedNumber={sameDay.issuedNumber}
                />
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogCancel>חזרה</AlertDialogCancel>
            {mergeTarget ? (
              <>
                <AlertDialogAction
                  className="border border-primary bg-primary-soft text-primary hover:bg-primary-soft"
                  onClick={() => create()}
                >
                  הזמנה נפרדת
                </AlertDialogAction>
                <AlertDialogAction onClick={() => create(mergeTarget.order.id)}>
                  איחוד ל{orderNumberLabel(mergeTarget.order.number)}
                </AlertDialogAction>
              </>
            ) : (
              <AlertDialogAction disabled={!isRecurring && sameDay.isLoading} onClick={() => create()}>
                יצירת ההזמנה
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {blocked ? null : (
        <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
          <div className="mx-auto flex max-w-5xl gap-2.5 md:justify-center">
            <Button
              size="lg"
              className="flex-1 md:w-[260px] md:flex-none"
              disabled={
                lines.length === 0 ||
                !activeRound ||
                (isRecurring && weekdays.length === 0) ||
                (askBranch && !activeBranchId)
              }
              onClick={() => setConfirmCreate(true)}
            >
              {isRecurring ? "יצירת ההזמנה הקבועה" : "יצירת ההזמנה"}
            </Button>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
