import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { Info, Plus, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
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
import { OrderLinesEditor, RoundPicker } from "@/components/admin/order-lines-editor";
import { OrderProductPicker } from "@/components/admin/order-product-picker";
import { PageTitleBar, Section } from "@/components/app/app-shell";
import { Button } from "@/components/app/button";
import { Card, EmptyState } from "@/components/app/card";
import {
  BranchPicker,
  FormField,
  TextArea,
  TextInput,
  WeekdayChips,
} from "@/components/app/form-controls";
import { Chip } from "@/components/app/status-chip";
import { findProduct, roundLabel, ROUNDS, type RoundId } from "@/data/catalog";
import {
  activeBranches,
  branchName,
  useCustomer,
  useCustomerPriceMap,
  type Customer,
} from "@/hooks/use-customers";
import {
  useCancelRecurring,
  usePauseRecurring,
  useRecurring,
  useResumeRecurring,
  useUpdateRecurringDetails,
  useUpdateRecurringLines,
  type RecurringOrder,
} from "@/hooks/use-recurring";
import { errorMessage } from "@/lib/error-message";
import { priceFor } from "@/lib/admin/pricing";
import { clampQty, formatDate, weekdaysLabel } from "@/lib/format";
import { nextEditableDelivery, nextRecurringDelivery } from "@/lib/recurring";
import { RECURRING_STATUS_LABEL } from "./recurring.index";

export const Route = createFileRoute("/admin/customers/$customerId/recurring/$recurringId")({
  head: () => ({
    meta: [
      { title: "הזמנה קבועה של לקוח — ניהול המאפייה" },
      {
        name: "description",
        content: "צפייה ועריכה של הזמנה קבועה של לקוח: מוצרים, ימי אספקה, סבב וסניף.",
      },
      { property: "og:title", content: "הזמנה קבועה של לקוח — ניהול המאפייה" },
      { property: "og:description", content: "צפייה ועריכה של הזמנה קבועה של לקוח." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminRecurringPage,
});

function AdminRecurringPage() {
  const { customerId, recurringId } = useParams({
    from: "/admin/customers/$customerId/recurring/$recurringId",
  });
  const { customer, isLoading: customerLoading } = useCustomer(customerId);
  const { recurring: rec, isLoading: recLoading } = useRecurring(recurringId);

  // תבנית של לקוח אחר בכתובת — מתייחסים אליה כלא-נמצאת.
  if (!customer || !rec || rec.customerId !== customerId) {
    return (
      <AdminShell>
        <Section className="pt-6 pb-10">
          {customerLoading || recLoading ? null : (
            <EmptyState title="ההזמנה הקבועה לא נמצאה" description="אפשר לחזור לכרטיס הלקוח." />
          )}
        </Section>
      </AdminShell>
    );
  }

  // מפתח לפי התבנית — טופס העריכה מאותחל מחדש אם עוברים לתבנית אחרת.
  return <RecurringEditor key={rec.id} customer={customer} rec={rec} />;
}

function RecurringEditor({ customer, rec }: { customer: Customer; rec: RecurringOrder }) {
  const navigate = useNavigate();
  const priceMap = useCustomerPriceMap(customer.id);
  const updateDetails = useUpdateRecurringDetails();
  const updateLines = useUpdateRecurringLines();
  const pauseRecurring = usePauseRecurring();
  const resumeRecurring = useResumeRecurring();
  const cancelRecurring = useCancelRecurring();

  const [name, setName] = useState(rec.name);
  const [weekdays, setWeekdays] = useState<number[]>(rec.weekdays);
  const [round, setRound] = useState<RoundId>(rec.round);
  const [note, setNote] = useState(rec.note ?? "");
  const [branchId, setBranchId] = useState<string | null>(rec.branchId);
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const q: Record<string, number> = {};
    for (const line of rec.lines) q[line.productId] = line.qty;
    return q;
  });
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [saving, setSaving] = useState(false);

  const allowedRounds = useMemo(
    () => ROUNDS.filter((r) => customer.allowedRounds.includes(r.id)),
    [customer],
  );

  // לקוח עם סניפים — בחירת סניף חובה (החלטה 25, נאכף גם בשרת); סניף יחיד נבחר מראש.
  // כאן גם משייכים תבנית "ללא סניף" שנוצרה לפני שהוגדרו ללקוח סניפים.
  const branches = activeBranches(customer);
  const askBranch = branches.length > 0;
  const pickedBranchId = branches.some((b) => b.id === branchId)
    ? branchId
    : branches.length === 1
      ? (branches[0]?.id ?? null)
      : null;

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

  const cancelled = rec.status === "cancelled";
  const next = rec.status === "active" ? nextRecurringDelivery(rec) : null;
  const editableNext = rec.status === "active" ? nextEditableDelivery(rec) : null;
  const backToCustomer = () =>
    void navigate({ to: "/admin/customers/$customerId", params: { customerId: customer.id } });

  const save = async () => {
    setSaving(true);
    try {
      await updateDetails.mutateAsync({
        id: rec.id,
        input: {
          branchId: askBranch ? pickedBranchId : rec.branchId,
          name: name.trim() || rec.name,
          weekdays,
          round,
          note,
        },
      });
      await updateLines.mutateAsync({ id: rec.id, lines });
      toast.success("ההזמנה הקבועה עודכנה. השינוי יופיע גם אצל הלקוח");
      backToCustomer();
    } catch (err) {
      toast.error(errorMessage(err, "שמירת ההזמנה הקבועה נכשלה"));
    } finally {
      setSaving(false);
    }
  };

  if (adding) {
    return (
      <AdminShell>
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
      </AdminShell>
    );
  }

  return (
    <AdminShell>
      <Section className="pt-4 pb-28">
        <PageTitleBar title={customer.name} onBack={backToCustomer} />

        <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[12px] font-bold text-primary">
          <Sparkles className="size-3.5" />
          הזמנה קבועה של הלקוח
        </div>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14.5px] font-bold text-heading">
              {weekdays.length ? weekdaysLabel(weekdays) : "בחרו ימי אספקה"}
            </span>
            <Chip tone={rec.status === "active" ? "neutral" : "muted"}>
              {RECURRING_STATUS_LABEL[rec.status]}
            </Chip>
          </div>
          {next ? (
            <div className="mt-1 text-[12px] text-primary">האספקה הבאה: {formatDate(next)}</div>
          ) : null}
          {cancelled ? (
            <div className="mt-1.5 text-[12px] text-muted-foreground">
              {roundLabel(rec.round)}
              {branchName(customer, rec.branchId)
                ? ` · סניף ${branchName(customer, rec.branchId)}`
                : null}
              {rec.note ? ` · הערה: ${rec.note}` : null}
            </div>
          ) : (
            <div className="mt-2.5 flex flex-col gap-3">
              <FormField label="שם ההזמנה הקבועה">
                <TextInput value={name} onChange={(e) => setName(e.target.value)} />
              </FormField>
              <div className="flex flex-col gap-2">
                <div className="text-[12px] font-semibold text-muted-foreground">ימי אספקה</div>
                <WeekdayChips value={weekdays} onChange={setWeekdays} />
              </div>
              {askBranch ? (
                <BranchPicker branches={branches} value={pickedBranchId} onChange={setBranchId} />
              ) : null}
              <RoundPicker rounds={allowedRounds} value={round} onChange={setRound} />
              <FormField label="הערה למאפייה">
                <TextArea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="הערות אספקה…"
                />
              </FormField>
            </div>
          )}
        </Card>

        {/* שינוי בתבנית חל קדימה בלבד (PRD §2.4) — אספקה שכבר ננעלה נערכת במסך ההזמנות. */}
        {next && editableNext && editableNext !== next ? (
          <div className="mt-3 flex items-start gap-1.5 rounded-[10px] bg-card-muted px-3 py-2.5 text-[12px] font-semibold text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0 text-primary" />
            <span>
              האספקה הקרובה ({formatDate(next)}) כבר ננעלה — שינוי כאן יחול החל מ־
              {formatDate(editableNext)}. את האספקה הקרובה עורכים במסך ההזמנות.
            </span>
          </div>
        ) : null}

        <div className="mt-4 mb-2 flex flex-col gap-2">
          {cancelled ? null : (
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
          )}
          <h2 className="text-[15px] font-bold text-heading">מוצרים קבועים</h2>
        </div>

        <OrderLinesEditor
          lines={lines}
          priceMap={priceMap}
          total={total}
          onSetQty={setQty}
          readOnly={cancelled}
        />

        {cancelled ? null : (
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                if (rec.status === "active") {
                  pauseRecurring.mutate(rec.id);
                  toast.success("ההזמנה הקבועה הושהתה");
                } else {
                  resumeRecurring.mutate(rec.id);
                  toast.success("ההזמנה הקבועה הופעלה מחדש");
                }
              }}
              className="w-full rounded-xl border border-border bg-card py-2.5 text-[12.5px] font-semibold text-foreground"
            >
              {rec.status === "active" ? "השהיית ההזמנה הקבועה" : "הפעלה מחדש"}
            </button>
            <button
              type="button"
              onClick={() => setCancelling(true)}
              className="w-full rounded-xl border border-border bg-transparent py-2.5 text-[12.5px] font-semibold text-destructive"
            >
              ביטול ההזמנה הקבועה
            </button>
          </div>
        )}
      </Section>

      <AlertDialog open={cancelling} onOpenChange={setCancelling}>
        <AlertDialogContent dir="rtl" className="text-right">
          <AlertDialogHeader>
            <AlertDialogTitle>לבטל את ההזמנה הקבועה?</AlertDialogTitle>
            <AlertDialogDescription>
              ההזמנה תפסיק להישלח בימי האספקה שנבחרו. אספקות שכבר ננעלו נשארות במסך ההזמנות.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogCancel>השארה</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                cancelRecurring.mutate(rec.id);
                toast.success("ההזמנה הקבועה בוטלה");
                backToCustomer();
              }}
            >
              ביטול ההזמנה הקבועה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {cancelled ? null : (
        <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
          <div className="mx-auto flex max-w-5xl gap-2.5">
            <Button
              size="lg"
              className="flex-1"
              disabled={
                saving ||
                lines.length === 0 ||
                weekdays.length === 0 ||
                !allowedRounds.some((r) => r.id === round) ||
                (askBranch && !pickedBranchId)
              }
              onClick={() => void save()}
            >
              שמירת השינויים
            </Button>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
