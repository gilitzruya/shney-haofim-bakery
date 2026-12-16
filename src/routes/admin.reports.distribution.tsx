import { createFileRoute } from "@tanstack/react-router";
import { ChevronDown, Printer, X } from "lucide-react";
import { useMemo, useState } from "react";

import { AdminShell } from "@/components/admin/admin-shell";
import { CustomerOrderCard, OrderNote, ProductThumb } from "@/components/admin/customer-order-card";
import { MatrixPickingSheet, MatrixScreenView } from "@/components/admin/matrix-picking-sheet";
import { PickingSheet } from "@/components/admin/picking-sheet";
import { ProductPickingSheet } from "@/components/admin/product-picking-sheet";
import { ReportDateNav } from "@/components/admin/report-date-nav";
import { ReportFilterDialog, type ReportFilterItem } from "@/components/admin/report-filter-dialog";
import { Section } from "@/components/app/app-shell";
import { EmptyState } from "@/components/app/card";
import { FilterChips } from "@/components/app/tabs";
import { departmentLabel, ROUNDS, roundLabel, type DepartmentId, type RoundId } from "@/data/catalog";
import { useOrdersRealtime } from "@/hooks/use-orders-realtime";
import { useAdminOrdersForDateWithRecurring } from "@/hooks/use-recurring";
import { tomorrowIso } from "@/lib/admin/dates";
import { DEFAULT_PAPER, PAPER_CHIPS, type PageSpec, type PaperSize } from "@/lib/admin/print-page";
import {
  buildDistributionReport,
  buildPickingReport,
  filterOrderViews,
  orderedCategories,
  orderedCustomers,
  orderedDepartments,
  pickingQty,
  shortName,
  type PickingRound,
  type ReportCustomer,
} from "@/lib/admin/reports";
import { formatDate, formatPrice, formatWeekday } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/reports/distribution")({
  // תאריך פתיחה — מדף הבית מגיעים עם יום העסקים הבא (שישי ← ראשון). בלי — מחר, כמו קודם.
  validateSearch: (search: Record<string, unknown>): { date?: string } =>
    typeof search["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search["date"]) ? { date: search["date"] } : {},
  head: () => ({
    meta: [
      { title: "דוח חלוקה — ניהול המאפייה" },
      { name: "description", content: "דף ליקוט להעמסה לפי מוצר, לפי לקוח ומוצר+לקוח, לפי סבב." },
      { property: "og:title", content: "דוח חלוקה — ניהול המאפייה" },
      { property: "og:description", content: "דף ליקוט להעמסה לפי מוצר, לפי לקוח ומוצר+לקוח, לפי סבב." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DistributionReportPage,
});

type ViewMode = "products" | "customers" | "matrix";
type RoundFilter = RoundId | "all";

const VIEW_CHIPS: Array<{ id: ViewMode; label: string }> = [
  { id: "products", label: "לפי מוצר" },
  { id: "customers", label: "לפי לקוח" },
  { id: "matrix", label: "מוצר+לקוח" },
];

/** רק מה שעדיין קיים באפשרויות של היום — בחירה ישנה שלא רלוונטית לא מסננת בשקט. */
function present(selected: ReadonlySet<string>, options: string[]): Set<string> {
  return new Set(options.filter((o) => selected.has(o)));
}

/** מחלקה ברשימות הסינון. "מוכן (לא בדוחות)" מתייחס לדוח הייצור — בליקוט המוצרים האלה כן מופיעים. */
function departmentItem(id: DepartmentId): ReportFilterItem {
  return { id, label: id === "none" ? "מוכן" : departmentLabel(id) };
}

/** לקוח ברשימות הסינון: קוד בנפרד, ו"סניף · שם". */
function customerItem(c: ReportCustomer): ReportFilterItem {
  return {
    id: c.key,
    code: c.customerCode,
    label: `${c.branchName ? `${c.branchName} · ` : ""}${shortName(c.customerName)}`,
  };
}

/** עד כמה לקוחות נכתבים בשמם בכותרת הדף המודפס; מעבר לזה רק הקודים, כדי שהכותרת תישאר בשורה. */
const PRINT_NAMED_CUSTOMERS = 6;

/**
 * מה נבחר, במילים — בפס הסיכום במסך ובכותרת כל דף מודפס ("סינון: …"), כדי שיהיה ברור שהדוח
 * חלקי ומה בדיוק בו: המחלקות והקטגוריות בשמן; לקוחות — קוד ושם, ומעל 6 רק הקודים.
 */
function describeFilter(
  departments: string[],
  categories: string[],
  customers: ReportFilterItem[],
): string | null {
  const parts = [
    departments.length ? departments.join(", ") : null,
    categories.length ? categories.join(", ") : null,
    customers.length === 0
      ? null
      : customers.length <= PRINT_NAMED_CUSTOMERS
        ? customers.map((c) => `${c.code ?? ""} ${c.label}`.trim()).join(", ")
        : `${customers.length} לקוחות: ${customers.map((c) => c.code ?? c.label).join(", ")}`,
  ];
  return parts.filter(Boolean).join(" · ") || null;
}

function DistributionReportPage() {
  const search = Route.useSearch();
  const [date, setDate] = useState(() => search.date ?? tomorrowIso());
  const [view, setView] = useState<ViewMode>("products");
  const [round, setRound] = useState<RoundFilter>("all");
  const [paper, setPaper] = useState<PaperSize>(DEFAULT_PAPER);
  const [departments, setDepartments] = useState<ReadonlySet<string>>(new Set());
  const [categories, setCategories] = useState<ReadonlySet<string>>(new Set());
  const [customers, setCustomers] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<"departments" | "categories" | "customers" | null>(null);

  const { views, isLoading } = useAdminOrdersForDateWithRecurring(date);
  useOrdersRealtime();
  const hydrated = !isLoading;
  const roundViews = useMemo(
    () => views.filter((v) => round === "all" || v.order.round === round),
    [views, round],
  );
  // הסינון (החלטה 40) — על ההזמנות עצמן, כך ששלוש הצורות, במסך ובהדפסה, מראות אותו דבר.
  // המחלקה מצמצמת גם את הרשימות של הקטגוריות והלקוחות (רק מה שקיים במחלקות שנבחרו).
  const departmentOptions = useMemo(() => orderedDepartments(roundViews), [roundViews]);
  const activeDepartments = useMemo(
    () => present(departments, departmentOptions),
    [departments, departmentOptions],
  );
  const departmentViews = useMemo(
    () =>
      filterOrderViews(roundViews, {
        departments: activeDepartments,
        categories: new Set(),
        customers: new Set(),
      }),
    [roundViews, activeDepartments],
  );
  const categoryOptions = useMemo(() => orderedCategories(departmentViews), [departmentViews]);
  const customerOptions = useMemo(() => orderedCustomers(departmentViews), [departmentViews]);
  const activeCategories = useMemo(() => present(categories, categoryOptions), [categories, categoryOptions]);
  const activeCustomers = useMemo(
    () => present(customers, customerOptions.map((c) => c.key)),
    [customers, customerOptions],
  );
  const filtered = useMemo(
    () =>
      filterOrderViews(departmentViews, {
        departments: new Set(),
        categories: activeCategories,
        customers: activeCustomers,
      }),
    [departmentViews, activeCategories, activeCustomers],
  );
  const groups = useMemo(() => buildDistributionReport(filtered), [filtered]);
  const pickingRounds = useMemo(() => buildPickingReport(filtered), [filtered]);
  const stopsCount = groups.reduce((sum, g) => sum + g.stops.length, 0);

  const departmentItems = useMemo(() => departmentOptions.map(departmentItem), [departmentOptions]);
  const categoryItems = useMemo(
    () => categoryOptions.map((c): ReportFilterItem => ({ id: c, label: c })),
    [categoryOptions],
  );
  const customerItems = useMemo(() => customerOptions.map(customerItem), [customerOptions]);
  // הנבחרים, בסדר של הרשימות (מחלקות / קטלוג / קוד לקוח) — לצ'יפים מתחת לכפתורים ולכותרת ההדפסה.
  const selectedDepartments = departmentItems.filter((d) => activeDepartments.has(d.id));
  const selectedCategories = categoryItems.filter((c) => activeCategories.has(c.id));
  const selectedCustomers = customerItems.filter((c) => activeCustomers.has(c.id));
  const filterLabel = describeFilter(
    selectedDepartments.map((d) => d.label),
    selectedCategories.map((c) => c.label),
    selectedCustomers,
  );
  // דפי הליקוט מודפסים לרוחב; A3 כברירת מחדל — המדפסת של המאפייה.
  const spec: PageSpec = { paper, landscape: true, filter: filterLabel ?? undefined };
  const without = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    next.delete(id);
    return next;
  };

  // לקוחות שנבחרו ליום אחד לא עוברים ליום אחר; הקטגוריות כן (אותן קטגוריות בכל יום).
  const changeDate = (next: string) => {
    setDate(next);
    setCustomers(new Set());
  };

  return (
    <AdminShell>
      {/* ההדפסה לפי התצוגה שנבחרה (החלטה 40). */}
      {view === "products" ? (
        <ProductPickingSheet date={date} rounds={pickingRounds} spec={spec} filterLabel={filterLabel} />
      ) : view === "customers" ? (
        <PickingSheet date={date} rounds={pickingRounds} spec={spec} filterLabel={filterLabel} />
      ) : (
        <MatrixPickingSheet date={date} rounds={pickingRounds} spec={spec} filterLabel={filterLabel} />
      )}
      <Section className="pt-6 pb-10 print:hidden">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h1 className="text-[19px] font-bold text-heading">דוח חלוקה</h1>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground print:hidden"
          >
            <Printer className="size-3.5" />
            הדפסה / PDF
          </button>
        </div>

        <ReportDateNav date={date} onChange={changeDate} />

        <div className="mt-3 flex flex-col gap-2 print:hidden">
          <FilterChips<ViewMode> chips={VIEW_CHIPS} value={view} onChange={setView} />
          <FilterChips<RoundFilter>
            chips={[{ id: "all", label: "כל הסבבים" }, ...ROUNDS.map((r) => ({ id: r.id, label: r.label }))]}
            value={round}
            onChange={setRound}
          />
          <div className="flex flex-wrap items-center gap-2">
            {departmentOptions.length > 1 ? (
              <FilterButton
                label="מחלקות"
                summary={selectedDepartments.length ? String(selectedDepartments.length) : "הכול"}
                active={selectedDepartments.length > 0}
                onClick={() => setDialog("departments")}
              />
            ) : null}
            {categoryOptions.length > 1 ? (
              <FilterButton
                label="קטגוריות"
                summary={selectedCategories.length ? String(selectedCategories.length) : "הכול"}
                active={selectedCategories.length > 0}
                onClick={() => setDialog("categories")}
              />
            ) : null}
            <FilterButton
              label="לקוחות"
              summary={selectedCustomers.length ? String(selectedCustomers.length) : "כולם"}
              active={selectedCustomers.length > 0}
              onClick={() => setDialog("customers")}
            />
            <div className="ms-auto">
              <FilterChips<PaperSize> chips={PAPER_CHIPS} value={paper} onChange={setPaper} />
            </div>
          </div>

          {/* מה נבחר — במלואו, כדי שיהיה ברור מה מוצג ומה יודפס. */}
          {selectedDepartments.length || selectedCategories.length || selectedCustomers.length ? (
            <div className="flex flex-col gap-2 rounded-[14px] border border-border bg-card px-3 py-2.5">
              {selectedDepartments.length ? (
                <SelectedRow
                  title="מחלקות שנבחרו:"
                  items={selectedDepartments}
                  onRemove={(id) => setDepartments(without(activeDepartments, id))}
                />
              ) : null}
              {selectedCategories.length ? (
                <SelectedRow
                  title="קטגוריות שנבחרו:"
                  items={selectedCategories}
                  onRemove={(id) => setCategories(without(activeCategories, id))}
                />
              ) : null}
              {selectedCustomers.length ? (
                <SelectedRow
                  title="לקוחות שנבחרו:"
                  items={selectedCustomers}
                  onRemove={(id) => setCustomers(without(activeCustomers, id))}
                />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setDepartments(new Set());
                  setCategories(new Set());
                  setCustomers(new Set());
                }}
                className="self-start text-[12px] font-bold text-primary"
              >
                ניקוי הכול
              </button>
            </div>
          ) : null}
        </div>

        <div className="mt-3 flex items-center justify-between rounded-[14px] bg-card-muted px-3.5 py-2.5 text-[12px] text-muted-foreground">
          <span>
            {formatWeekday(date)}, {formatDate(date)}
            {filterLabel ? " · סינון פעיל" : ""}
          </span>
          <span className="font-bold text-heading">{stopsCount} תחנות חלוקה</span>
        </div>

        <div className="mt-3 flex flex-col gap-4">
          {!hydrated ? null : groups.length === 0 ? (
            <EmptyState
              title="אין חלוקה ליום זה"
              description={
                filterLabel
                  ? "אין הזמנות שמתאימות לסינון שנבחר."
                  : "לא נמצאו הזמנות פעילות לתאריך שנבחר."
              }
            />
          ) : view === "products" ? (
            pickingRounds.map((r) => <PickingRoundSection key={r.round} round={r} />)
          ) : view === "matrix" ? (
            pickingRounds.map((r) => <MatrixScreenView key={r.round} round={r} spec={spec} />)
          ) : (
            groups.map((group) => (
              <section key={group.round} className="flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[15px] font-bold text-heading">{roundLabel(group.round)}</h2>
                  <span className="text-[11.5px] text-muted-foreground">
                    {group.stops.length} תחנות · {formatPrice(group.total)}
                  </span>
                </div>

                {group.stops.map((stop) => (
                  <CustomerOrderCard key={stop.view.order.id} view={stop.view} lines={stop.lines} />
                ))}
              </section>
            ))
          )}
        </div>
      </Section>

      <ReportFilterDialog
        open={dialog === "departments"}
        onOpenChange={(open) => setDialog(open ? "departments" : null)}
        title="סינון לפי מחלקות"
        description="הדוח, במסך ובהדפסה, יכלול רק את המוצרים מהמחלקות המסומנות. בלי סימון — כל המחלקות."
        allLabel="כל המחלקות"
        emptyLabel="אין מחלקות."
        items={departmentItems}
        value={activeDepartments}
        onChange={(next) => {
          setDepartments(next);
          setDialog(null);
        }}
      />
      <ReportFilterDialog
        open={dialog === "categories"}
        onOpenChange={(open) => setDialog(open ? "categories" : null)}
        title="סינון לפי קטגוריות"
        description="הדוח, במסך ובהדפסה, יכלול רק את המוצרים מהקטגוריות המסומנות. בלי סימון — כל הקטגוריות."
        allLabel="כל הקטגוריות"
        emptyLabel="אין קטגוריות."
        items={categoryItems}
        value={activeCategories}
        onChange={(next) => {
          setCategories(next);
          setDialog(null);
        }}
      />
      <ReportFilterDialog
        open={dialog === "customers"}
        onOpenChange={(open) => setDialog(open ? "customers" : null)}
        title="סינון לפי לקוחות"
        description="הדוח, במסך ובהדפסה, יכלול רק את הלקוחות המסומנים. בלי סימון — כל הלקוחות."
        allLabel="כל הלקוחות"
        emptyLabel="לא נמצאו לקוחות."
        searchPlaceholder="חיפוש לפי שם או קוד"
        items={customerItems}
        value={activeCustomers}
        onChange={(next) => {
          setCustomers(next);
          setDialog(null);
        }}
      />
    </AdminShell>
  );
}

/** כפתור סינון שפותח חלון בחירה (החלטה 40): "קטגוריות: הכול ▾", ואחרי בחירה "קטגוריות: 2 ▾". */
function FilterButton({
  label,
  summary,
  active,
  onClick,
}: {
  label: string;
  summary: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-semibold whitespace-nowrap",
        active
          ? "border-accent bg-accent text-accent-foreground"
          : "border-primary bg-transparent text-primary",
      )}
    >
      {label}: {summary}
      <ChevronDown className="size-3.5" />
    </button>
  );
}

/** שורת הנבחרים מתחת לכפתורים: צ'יפ לכל פריט, ו-✕ שמסיר רק אותו. */
function SelectedRow({
  title,
  items,
  onRemove,
}: {
  title: string;
  items: ReportFilterItem[];
  onRemove: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11.5px] text-muted-foreground">{title}</span>
      {items.map((item) => (
        <span
          key={item.id}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-accent bg-accent py-0.5 ps-2.5 pe-1 text-[12px] font-semibold text-accent-foreground"
        >
          <span className="truncate">
            {item.code ? <span className="me-1 tabular-nums">{item.code}</span> : null}
            {item.label}
          </span>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`הסרת ${item.label}`}
            className="flex size-4 shrink-0 items-center justify-center rounded-full"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

/** דף הליקוט במסך: כרטיס לכל מוצר (עם תמונה, החלטה 38), ובו הלקוחות והכמויות — אותו סדר כמו בהדפסה. */
function PickingRoundSection({ round }: { round: PickingRound }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[15px] font-bold text-heading">{roundLabel(round.round)}</h2>
        <span className="text-[11.5px] text-muted-foreground">
          {round.products.length} מוצרים · {round.customersCount} לקוחות
        </span>
      </div>

      {round.products.map((product) => (
        <article
          key={product.productId}
          className="overflow-hidden rounded-[16px] border border-border bg-card"
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <ProductThumb imageUrl={product.imageUrl} name={product.productName} />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[14px] font-bold text-heading">{product.productName}</span>
                <span className="text-[11px] text-muted-foreground">
                  {product.sku ? `קוד ${product.sku} · ` : ""}
                  {product.categoryName}
                </span>
              </div>
            </div>
            <span className="shrink-0 text-[13.5px] font-bold text-heading">
              {pickingQty(product.total, product.unit)}
            </span>
          </div>
          <ul className="flex flex-col">
            {product.lines.map((line) => (
              <li
                key={line.key}
                className="flex items-center justify-between gap-3 border-b border-border px-3.5 py-2 last:border-b-0"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-[13px] text-foreground">
                    {line.customerCode ? (
                      <span className="me-1.5 text-[11px] text-muted-foreground">{line.customerCode}</span>
                    ) : null}
                    {line.branchName ? <span className="font-semibold">{line.branchName} · </span> : null}
                    {line.customerName}
                  </span>
                  {line.note ? <OrderNote note={line.note} /> : null}
                </div>
                <span className="shrink-0 text-[13.5px] font-bold text-heading">
                  {pickingQty(line.qty, product.unit)}
                </span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}
