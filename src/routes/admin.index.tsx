import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Croissant,
  ChevronDown,
  ChevronLeft,
  FileText,
  Receipt,
  RefreshCw,
  Trash2,
  Truck,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";


import { AdminShell } from "@/components/admin/admin-shell";
import { BakingSheet } from "@/components/admin/baking-sheet";
import { PickingSheet } from "@/components/admin/picking-sheet";
import { BusinessDaySummaryCard } from "@/components/admin/business-day-summary-card";
import { DeleteDraftDialog } from "@/components/admin/delete-draft-dialog";
import { IssueDeliveryNotesDialog } from "@/components/admin/issue-delivery-notes-dialog";
import { Section } from "@/components/app/app-shell";
import { Spinner } from "@/components/app/button";
import { Chip } from "@/components/app/status-chip";
import { orderDate, useAdminStalledDrafts, useRecentAdminOrders, type AdminOrderView } from "@/hooks/use-orders";
import { useAdminOrdersForDateWithRecurring, useMaterializeRecurringOccurrence } from "@/hooks/use-recurring";
import { useDocuments, useIssueDocuments } from "@/hooks/use-documents";
import { useAdminOrderDrafts, useDeleteAdminOrderDraft, type AdminOrderDraft } from "@/hooks/use-admin-drafts";
import { classifyForIssuing } from "@/lib/admin/accounting";
import { errorMessage } from "@/lib/error-message";
import { useCutoffExceptions, useCutoffRules } from "@/hooks/use-cutoff";
import { useOrdersRealtime } from "@/hooks/use-orders-realtime";
import { intakeDayLabel, isNewOrder, nextBusinessDayIso } from "@/lib/admin/dates";
import { summarizeDay } from "@/lib/admin/selectors";
import { DEFAULT_PAPER } from "@/lib/admin/print-page";
import { buildDepartmentReports, buildPickingReport } from "@/lib/admin/reports";
import { serverNowMs } from "@/lib/cutoff";
import {
  formatDate,
  formatIsraelDayTime,
  formatIsraelTime,
  formatPrice,
  formatShortDateNumeric,
  formatWeekday,
  orderNumberLabel,
} from "@/lib/format";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "ניהול המאפייה — מאפיית שני האופים" },
      {
        name: "description",
        content: "מסך הניהול היומי של המאפייה: סיכום ההזמנות ליום העסקים הבא, דוח ייצור ודוח חלוקה.",
      },
      { property: "og:title", content: "ניהול המאפייה — מאפיית שני האופים" },
      { property: "og:description", content: "סיכום ההזמנות ליום העסקים הבא ופעולות תפעוליות יומיות." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminHomePage,
});

type PrintTarget = "production" | "distribution" | null;

function AdminHomePage() {
  const { documents } = useDocuments();
  const issueDocuments = useIssueDocuments();
  // יום העסקים הבא (שישי ומוצ"ש ← ראשון, ערב חג ← היום שאחרי החג) לפי כללי הסגירה והחגים
  // שהוגדרו בניהול. מחושב בכל רינדור, כדי שלא יתיישן אם הדף נשאר פתוח אחרי חצות.
  const { cutoffRules, isLoading: loadingRules } = useCutoffRules();
  const { cutoffExceptions, isLoading: loadingExceptions } = useCutoffExceptions();
  const date = nextBusinessDayIso(cutoffRules, cutoffExceptions);
  const { views: dayViews, isLoading: loadingDay } = useAdminOrdersForDateWithRecurring(date);
  const { views: recentViews, isLoading: loadingRecent } = useRecentAdminOrders();
  const { views: stalledDrafts, isLoading: loadingDrafts } = useAdminStalledDrafts();
  // הזמנות שבעל המאפייה התחיל בשם לקוח ולא סיים (החלטה 34).
  const { drafts: adminDrafts, isLoading: loadingAdminDrafts } = useAdminOrderDrafts();
  const hydrated =
    !loadingRules && !loadingExceptions && !loadingDay && !loadingRecent && !loadingDrafts && !loadingAdminDrafts;
  const materialize = useMaterializeRecurringOccurrence();

  const [issuingDocs, setIssuingDocs] = useState(false);
  const [confirmIssue, setConfirmIssue] = useState(false);
  // מחיקת טיוטת ניהול ישר מ"דורש טיפול" (החלטה 39), עם אישור.
  const deleteDraft = useDeleteAdminOrderDraft();
  const [draftToDelete, setDraftToDelete] = useState<AdminOrderDraft | null>(null);

  const summary = useMemo(() => summarizeDay(dayViews, date), [dayViews, date]);
  const productionReports = useMemo(() => buildDepartmentReports(dayViews), [dayViews]);
  const pickingRounds = useMemo(() => buildPickingReport(dayViews), [dayViews]);

  const [printTarget, setPrintTarget] = useState<PrintTarget>(null);
  const [printNonce, setPrintNonce] = useState(0);

  useEffect(() => {
    if (!printTarget || printNonce === 0) return;
    // ממתינים לרינדור הגיליון לפני פתיחת חלון ההדפסה.
    // לא מסירים את הגיליון אחרי ההדפסה — בחלק מהדפדפנים בנייד
    // אירוע afterprint נורה לפני שנוצר ה-PDF, וההסרה גורמת לדף ריק.
    const timer = window.setTimeout(() => window.print(), 300);
    return () => window.clearTimeout(timer);
  }, [printTarget, printNonce]);

  const printReport = (target: Exclude<PrintTarget, null>) => {
    setPrintTarget(target);
    setPrintNonce((n) => n + 1);
  };


  // רק הזמנות שנשלחו ושעוד אין להן תעודה שהופקה בהצלחה (הפקה שנכשלה נשלחת שוב). הזמנה שנערכה
  // אחרי ההפקה מופקת מחדש מפירוט ההזמנה בלבד. ההפקה עצמה רק אחרי אישור בחלון — שם רואים לאילו
  // הזמנות בדיוק, ואפשר להוריד סימון.
  const handleIssueDeliveryNotes = () => {
    if (issuingDocs) return;
    if (classifyForIssuing(dayViews, documents).eligible.length === 0) {
      toast("לכל ההזמנות כבר הופקו תעודות משלוח");
      return;
    }
    setConfirmIssue(true);
  };

  const issueSelected = async (pendingViews: AdminOrderView[]) => {
    setConfirmIssue(false);
    setIssuingDocs(true);
    try {
      // הזמנה קבועה וירטואלית חייבת רשומת `orders` אמיתית לפני שאפשר להפיק לה תעודה
      // (PRD §4.1) — ממששים כל שורה כזו קודם, ואז מפיקים על ה-id-ים האמיתיים.
      const pendingOrderIds = await Promise.all(
        pendingViews.map((v) => {
          if (!v.isVirtual || !v.order.recurringId) return v.order.id;
          return materialize.mutateAsync({ recurringId: v.order.recurringId, date });
        }),
      );
      const { issued, failed } = await issueDocuments.mutateAsync({
        orderIds: pendingOrderIds,
        type: "delivery_note",
      });
      if (failed === 0) toast.success(`הופקו ${issued} תעודות משלוח בריווחית`);
      else toast.error(`הופקו ${issued} תעודות, ${failed} נכשלו — הפירוט ביומן המסמכים`);
    } catch {
      toast.error("הפקת תעודות המשלוח נכשלה");
    } finally {
      setIssuingDocs(false);
    }
  };

  // תג "חדש" פוקע בלי קשר לרענון נתונים — לפי שעון השרת (`serverNowMs`), בלי קריאת רשת נוספת.
  const [nowMs, setNowMs] = useState(() => serverNowMs());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(serverNowMs()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const recentIntake = useMemo(
    () =>
      recentViews.map((view) => ({
        view,
        day: intakeDayLabel(view.order.createdAt),
        time: formatIsraelTime(view.order.createdAt),
        isNew: isNewOrder(view.order.createdAt, nowMs),
      })),
    [recentViews, nowMs],
  );
  const [intakeExpanded, setIntakeExpanded] = useState(false);
  const visibleIntake = intakeExpanded ? recentIntake : recentIntake.slice(0, 3);

  const { refresh: refreshOrders, lastUpdatedAt } = useOrdersRealtime();

  return (
    <AdminShell>
      {printTarget === "production" ? <BakingSheet date={date} reports={productionReports} round="all" paper={DEFAULT_PAPER} /> : null}
      {/* "דוח חלוקה" מהדף הראשי = דף הליקוט, ברירת המחדל של מסך דוח החלוקה. */}
      {printTarget === "distribution" ? <PickingSheet date={date} rounds={pickingRounds} spec={{ paper: DEFAULT_PAPER, landscape: true }} /> : null}

      <Section className="pt-4 pb-10 md:pt-6 print:hidden">
        <BusinessDaySummaryCard summary={hydrated ? summary : { date, ordersCount: 0, productsCount: 0, total: 0 }} views={hydrated ? dayViews : []} />

        <div className="mt-3 grid grid-cols-3 gap-3">
          <PrintReportButton
            icon={<Truck className="size-5" />}
            top="הדפסת"
            bottom="דוח חלוקה"
            onClick={() => printReport("distribution")}
          />
          <PrintReportButton
            icon={<FileText className="size-5" />}
            top="הדפסת"
            bottom="דוח אפייה"
            onClick={() => printReport("production")}
          />
          <PrintReportButton
            icon={<Receipt className="size-5" />}
            top="הפקת"
            bottom="תעודות משלוח"
            loading={issuingDocs}
            onClick={handleIssueDeliveryNotes}
          />
        </div>

        <div className="mt-3 rounded-[22px] border border-border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-primary">הזמנות אחרונות</h2>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                מתעדכן אוטומטית{lastUpdatedAt ? ` • עודכן לאחרונה ${lastUpdatedAt}` : ""}
              </div>
            </div>
            <button
              type="button"
              aria-label="רענון"
              onClick={refreshOrders}
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-primary"
            >
              <RefreshCw className="size-4" />
            </button>
          </div>

          <div className="mt-3">
            {!hydrated || recentIntake.length === 0 ? (
              <div className="py-3 text-center text-[12.5px] text-muted-foreground">אין הזמנות עדיין</div>
            ) : (
              visibleIntake.map(({ view, day, time, isNew }) => (
                <Link
                  key={view.order.id}
                  to="/admin/orders/$orderId"
                  params={{ orderId: view.order.id }}
                  className="flex items-center gap-2 border-b border-dashed border-border py-2.5 no-underline last:border-b-0"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-foreground">{view.customerName}</span>
                      {isNew ? <Chip tone="accent">חדש</Chip> : null}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {orderNumberLabel(view.order.number)} ל{formatWeekday(orderDate(view.order))}{" "}
                      · {formatShortDateNumeric(orderDate(view.order))}
                      {view.order.branch ? ` · סניף ${view.order.branch.name}` : null}
                    </span>
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-[12px] text-muted-foreground tabular-nums">
                    {day} · {time}
                  </span>
                  <span className="w-[74px] shrink-0 text-end text-[13px] font-bold text-heading tabular-nums">
                    {formatPrice(view.total)}
                  </span>
                  <ChevronLeft className="size-4 shrink-0 text-primary" />
                </Link>
              ))
            )}
          </div>

          {hydrated && recentIntake.length > 3 ? (
            <button
              type="button"
              aria-expanded={intakeExpanded}
              onClick={() => setIntakeExpanded((v) => !v)}
              className="mt-2 flex w-full items-center justify-center gap-1.5 py-1 text-[12.5px] font-bold text-primary"
            >
              {intakeExpanded ? "הצגה מצומצמת" : `לכל ההזמנות האחרונות (${recentIntake.length})`}
              <ChevronDown className={`size-4 transition-transform ${intakeExpanded ? "rotate-180" : ""}`} />
            </button>
          ) : null}
        </div>


        {hydrated && (stalledDrafts.length > 0 || adminDrafts.length > 0) ? (
          <div className="mt-3 rounded-[22px] border border-border bg-card p-4">
            <h2 className="text-[16px] font-bold text-primary">דורש טיפול</h2>
            <div className="mt-2">
              {stalledDrafts.length > 0 ? (
                <AttentionRow
                  icon={<AlertTriangle className="size-[18px] text-destructive" />}
                  text={`${stalledDrafts.length} טיוטות עדיין לא אושרו`}
                  count={stalledDrafts.length}
                />
              ) : null}
              {adminDrafts.map((d) => (
                <div
                  key={`${d.customerId}-${d.kind}`}
                  className="flex items-center gap-2 border-b border-dashed border-border py-2.5 last:border-b-0"
                >
                  <Link
                    to="/admin/customers/$customerId/new-order"
                    params={{ customerId: d.customerId }}
                    search={{ type: d.kind }}
                    className="flex min-w-0 flex-1 items-center gap-2 no-underline"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-foreground">
                        {d.kind === "recurring" ? "הזמנה קבועה שלא הסתיימה" : "הזמנה שלא הסתיימה"} — {d.customerName}
                      </span>
                      <span className="block text-[11.5px] text-muted-foreground">
                        טיוטה שלכם · נשמרה {formatIsraelDayTime(d.updatedAt)}
                      </span>
                    </span>
                    <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                  <button
                    type="button"
                    aria-label="מחיקת הטיוטה"
                    onClick={() => setDraftToDelete(d)}
                    className="shrink-0 p-1 text-muted-foreground"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-3 grid grid-cols-2 gap-3">
          <ShortcutTile to="/admin/customers" icon={<Users className="size-5" />} title="לקוחות" subtitle="ניהול לקוחות" />
          <ShortcutTile to="/admin/products" icon={<Croissant className="size-5" />} title="מוצרים" subtitle="ניהול מוצרים" />
        </div>
      </Section>

      <IssueDeliveryNotesDialog
        open={confirmIssue}
        onOpenChange={setConfirmIssue}
        date={date}
        views={dayViews}
        documents={documents}
        onConfirm={(views) => void issueSelected(views)}
      />

      <DeleteDraftDialog
        target={draftToDelete}
        onClose={() => setDraftToDelete(null)}
        onConfirm={() => {
          if (!draftToDelete) return;
          deleteDraft.mutate(
            { customerId: draftToDelete.customerId, kind: draftToDelete.kind },
            {
              onSuccess: () => toast.success("הטיוטה נמחקה"),
              onError: (e) => toast.error(errorMessage(e, "מחיקת הטיוטה נכשלה")),
            },
          );
          setDraftToDelete(null);
        }}
      />
    </AdminShell>
  );
}

function PrintReportButton({
  icon,
  top,
  bottom,
  loading,
  onClick,
}: {
  icon: React.ReactNode;
  top: string;
  bottom: string;
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="flex flex-col items-center rounded-[18px] border border-primary/20 bg-primary-soft px-1 py-3 shadow-sm active:scale-95 transition-transform duration-75 disabled:opacity-60"
    >
      <span className="text-[10px] leading-tight font-semibold text-primary text-center">{top}</span>
      <span className="text-[12px] leading-tight font-bold text-primary text-center">{bottom}</span>
      <span className="mt-3 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        {loading ? <Spinner className="border-primary-foreground/40 border-t-primary-foreground" /> : icon}
      </span>
    </button>
  );
}

function AttentionRow({ icon, text, count }: { icon: React.ReactNode; text: string; count: number }) {
  return (
    <div className="flex items-center gap-2 border-b border-dashed border-border py-2.5 last:border-b-0">
      <span className="w-8 shrink-0 rounded-full bg-destructive-bg py-[3px] text-center text-[11px] font-bold text-destructive">
        {count}
      </span>
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-foreground">{text}</span>
      <span className="shrink-0">{icon}</span>
    </div>
  );
}

function ShortcutTile({
  to,
  icon,
  title,
  subtitle,
}: {
  to: "/admin/customers" | "/admin/products";
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between gap-2 rounded-[18px] border border-primary/20 bg-primary-soft px-3 py-3.5 no-underline shadow-sm"
    >
      <ChevronLeft className="size-4 shrink-0 text-primary" />
      <span className="flex min-w-0 items-center gap-2 text-right">
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-bold text-heading">{title}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{subtitle}</span>
        </span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          {icon}
        </span>
      </span>
    </Link>
  );
}
