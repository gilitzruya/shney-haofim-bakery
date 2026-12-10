import {
  catalogCategories,
  DEPARTMENTS,
  findProduct,
  ROUNDS,
  type DepartmentId,
  type RoundId,
  type Unit,
} from "@/data/catalog";
import type { AdminOrderView } from "@/hooks/use-orders";
import { parseDate } from "@/lib/format";

/** שישי: הייצור לשני הסבבים נעשה בזמנים שונים, ולכן דף נפרד לכל סבב (PRD §4.10). */
export function isFriday(iso: string): boolean {
  return parseDate(iso).getDay() === 5;
}

export interface ProductionRow {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  imageUrl: string | undefined;
  qty: number;
  byRound: Record<string, number>;
}

export interface ProductionGroup {
  categoryId: string;
  categoryName: string;
  rows: ProductionRow[];
  itemsCount: number;
}

/** סיכום כמויות הייצור ליום אספקה, מקובץ לפי קטגוריה. שם/קוד/יחידה מגיעים מה-snapshot
 * שנשמר בשורת ההזמנה (לא מהקטלוג החי) — קטגוריה, מחלקה ותמונה עדיין נגזרות מהקטלוג החי, כי
 * אלה לא נתונים שצריך "להקפיא" בזמן ההזמנה. רק מוצרים שהוזמנו נכנסים לדוח.
 * `department` — רק מוצרי המחלקה הזו (דוח מחלקה); בלעדיו — כל המוצרים. */
function buildProductionReport(
  views: AdminOrderView[],
  department?: DepartmentId | undefined,
): ProductionGroup[] {
  const totals = new Map<string, ProductionRow>();

  for (const view of views) {
    for (const line of view.order.lines) {
      if (line.qty <= 0) continue;
      const catalogProduct = findProduct(line.productId);
      if (!catalogProduct) continue; // אין קטגוריה חיה לשבץ אליה
      if (department && catalogProduct.department !== department) continue;
      const row =
        totals.get(line.productId) ??
        ({
          productId: line.productId,
          productName: line.productName,
          sku: line.sku,
          unit: line.unit,
          imageUrl: catalogProduct.imageUrl,
          qty: 0,
          byRound: {},
        } satisfies ProductionRow);
      row.qty += line.qty;
      row.byRound[view.order.round] = (row.byRound[view.order.round] ?? 0) + line.qty;
      totals.set(line.productId, row);
    }
  }

  return catalogCategories()
    .map((category) => {
      const rows = category.products
        .map((p) => totals.get(p.id))
        .filter((r): r is ProductionRow => Boolean(r));
      return {
        categoryId: category.id,
        categoryName: category.name,
        rows,
        itemsCount: rows.length,
      };
    })
    .filter((g) => g.rows.length > 0);
}

export interface DepartmentReport {
  department: DepartmentId;
  title: string;
  groups: ProductionGroup[];
}

/** דוח ייצור לכל מחלקה שיש בה מה לייצר — בלי `none` (מוצרים מוכנים לא מיוצרים). */
export function buildDepartmentReports(views: AdminOrderView[]): DepartmentReport[] {
  return DEPARTMENTS.filter((d) => d.id !== "none")
    .map((d) => ({ department: d.id, title: d.reportTitle, groups: buildProductionReport(views, d.id) }))
    .filter((r) => r.groups.length > 0);
}

export interface DistributionLine {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  imageUrl: string | undefined;
  qty: number;
}

export interface DistributionStop {
  view: AdminOrderView;
  lines: DistributionLine[];
}

export interface DistributionGroup {
  round: RoundId | string;
  stops: DistributionStop[];
  itemsCount: number;
  total: number;
}

/** דוח חלוקה: תחנות לפי סבב, לפי סדר א״ב של שם הלקוח. */
export function buildDistributionReport(views: AdminOrderView[]): DistributionGroup[] {
  const byRound = new Map<string, DistributionStop[]>();

  for (const view of views) {
    const lines: DistributionLine[] = [];
    for (const line of view.order.lines) {
      if (line.qty <= 0) continue;
      lines.push({
        productId: line.productId,
        productName: line.productName,
        sku: line.sku,
        unit: line.unit,
        imageUrl: findProduct(line.productId)?.imageUrl,
        qty: line.qty,
      });
    }
    if (!lines.length) continue;
    const stops = byRound.get(view.order.round) ?? [];
    stops.push({ view, lines });
    byRound.set(view.order.round, stops);
  }

  return [...byRound.entries()].map(([round, stops]) => {
    stops.sort((a, b) => a.view.customerName.localeCompare(b.view.customerName, "he"));
    return {
      round,
      stops,
      itemsCount: stops.reduce((sum, s) => sum + s.lines.length, 0),
      total: stops.reduce((sum, s) => sum + s.view.total, 0),
    };
  });
}

/** לקוח בדף הליקוט: לקוח + סניף — סניף הוא ארגז נפרד (החלטה 25). */
export function pickingCustomerKey(view: AdminOrderView): string {
  return `${view.order.customerId}|${view.order.branch?.id ?? ""}`;
}

/** שם הקטגוריה של כל מוצר בקטלוג, והסדר שלו בקטלוג. מוצר שנמחק אחרי שהוזמן — אין לו (ראו OTHER). */
function catalogIndex(): Map<string, { index: number; categoryName: string; department: DepartmentId }> {
  const catalogOrder = new Map<string, { index: number; categoryName: string; department: DepartmentId }>();
  let index = 0;
  for (const category of catalogCategories()) {
    for (const p of category.products) {
      catalogOrder.set(p.id, { index: index++, categoryName: category.name, department: p.department });
    }
  }
  return catalogOrder;
}

/** הקטגוריה של מוצר שכבר לא בקטלוג. */
const OTHER_CATEGORY = "אחר";

/**
 * סינון דוח החלוקה (החלטה 40). קבוצה ריקה = הכול. `departments` — מזהי מחלקה (DepartmentId);
 * `customers` — מפתחות pickingCustomerKey.
 */
export interface ReportFilter {
  departments: ReadonlySet<string>;
  categories: ReadonlySet<string>;
  customers: ReadonlySet<string>;
}

/** מחלקה של מוצר שכבר לא בקטלוג — כמו בדף הליקוט ("מוכן"). */
const OTHER_DEPARTMENT: DepartmentId = "none";

/**
 * הזמנות היום אחרי הסינון: רק הלקוחות שנבחרו, ובכל הזמנה רק שורות מהמחלקות ומהקטגוריות שנבחרו
 * (הזמנה שלא נשאר בה כלום יוצאת). הסכום ומספר השורות מחושבים מחדש. שלוש צורות הדוח — במסך
 * ובהדפסה — נבנות מהתוצאה, כך שכולן מראות בדיוק את אותו דבר.
 */
export function filterOrderViews(views: AdminOrderView[], filter: ReportFilter): AdminOrderView[] {
  if (filter.departments.size === 0 && filter.categories.size === 0 && filter.customers.size === 0) {
    return views;
  }
  const catalogOrder = catalogIndex();
  const keep = (productId: string) => {
    const entry = catalogOrder.get(productId);
    return (
      (filter.departments.size === 0 || filter.departments.has(entry?.department ?? OTHER_DEPARTMENT)) &&
      (filter.categories.size === 0 || filter.categories.has(entry?.categoryName ?? OTHER_CATEGORY))
    );
  };
  return views.flatMap((view) => {
    if (filter.customers.size > 0 && !filter.customers.has(pickingCustomerKey(view))) return [];
    const lines = view.order.lines.filter((l) => keep(l.productId));
    if (!lines.some((l) => l.qty > 0)) return [];
    return [
      {
        ...view,
        order: { ...view.order, lines },
        itemsCount: lines.length,
        total: lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0),
      },
    ];
  });
}

/** המחלקות שהוזמנו מהן בהזמנות האלה, בסדר המחלקות (כמו בדוח הייצור) — לחלון הסינון. */
export function orderedDepartments(views: AdminOrderView[]): DepartmentId[] {
  const catalogOrder = catalogIndex();
  const found = new Set<DepartmentId>();
  for (const view of views) {
    for (const line of view.order.lines) {
      if (line.qty > 0) found.add(catalogOrder.get(line.productId)?.department ?? OTHER_DEPARTMENT);
    }
  }
  return DEPARTMENTS.flatMap((d) => (found.has(d.id) ? [d.id] : []));
}

/** הקטגוריות שהוזמנו בהזמנות האלה, בסדר הקטלוג ("אחר" בסוף) — לחלון הסינון. */
export function orderedCategories(views: AdminOrderView[]): string[] {
  const catalogOrder = catalogIndex();
  const found = new Map<string, number>();
  for (const view of views) {
    for (const line of view.order.lines) {
      if (line.qty <= 0) continue;
      const entry = catalogOrder.get(line.productId);
      const name = entry?.categoryName ?? OTHER_CATEGORY;
      found.set(name, Math.min(found.get(name) ?? Number.MAX_SAFE_INTEGER, entry?.index ?? Number.MAX_SAFE_INTEGER));
    }
  }
  return [...found.entries()].sort((a, b) => a[1] - b[1]).map(([name]) => name);
}

export interface ReportCustomer {
  key: string;
  customerCode: string | null;
  customerName: string;
  branchName: string | null;
}

/** הלקוחות (לקוח + סניף) שהזמינו בהזמנות האלה, לפי קוד — לחלון סינון הלקוחות. */
export function orderedCustomers(views: AdminOrderView[]): ReportCustomer[] {
  const customers = new Map<string, ReportCustomer>();
  for (const view of views) {
    if (!view.order.lines.some((l) => l.qty > 0)) continue;
    const key = pickingCustomerKey(view);
    if (!customers.has(key))
      customers.set(key, {
        key,
        customerCode: view.customerCode,
        customerName: view.customerName,
        branchName: view.order.branch?.name ?? null,
      });
  }
  return [...customers.values()].sort(byCustomerCode);
}

/** שם לקוח קצר לדף צפוף — בלי סיומת "בע״מ", שלא עוזרת לזהות את הארגז. */
export function shortName(name: string): string {
  return name
    .replace(/\s*בע["״]?מ\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** כמות בדף הליקוט: שלם כמו שהוא, משקל עם ספרה אחת אחרי הנקודה ו"ק״ג". */
export function pickingQty(qty: number, unit: "unit" | "kg"): string {
  const n = Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 10) / 10);
  return unit === "kg" ? `${n} ק״ג` : n;
}

export interface PickingLine {
  key: string;
  customerCode: string | null;
  customerName: string;
  branchName: string | null;
  note: string | null;
  qty: number;
}

export interface PickingProduct {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  imageUrl: string | undefined;
  categoryName: string;
  department: DepartmentId;
  total: number;
  lines: PickingLine[];
}

/** סדר הלקוחות בדף הליקוט: לפי קוד לקוח (מספרי), ואז לפי שם — אותו סדר בכל מקום בדף. */
function byCustomerCode(
  a: { customerCode: string | null; customerName: string },
  b: { customerCode: string | null; customerName: string },
): number {
  const code = (c: string | null) => Number(c ?? Number.MAX_SAFE_INTEGER);
  return code(a.customerCode) - code(b.customerCode) || a.customerName.localeCompare(b.customerName, "he");
}

export interface PickingCustomerItem {
  productId: string;
  categoryName: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  qty: number;
}

export interface PickingCustomer {
  key: string;
  customerCode: string | null;
  customerName: string;
  branchName: string | null;
  note: string | null;
  items: PickingCustomerItem[];
}

/**
 * אותם מוצרים של דף הליקוט, הפוך — לקוח אחרי לקוח, וכל לקוח עם המוצרים שלו (PRD §4.11: קובייה
 * לכל לקוח — מכינים ארגז אחרי ארגז). הלקוחות לפי קוד, המוצרים אצל כל לקוח בסדר שהתקבל (מחלקה
 * ואז סדר הקטלוג). הערת ההזמנה פעם אחת ללקוח.
 */
export function pickingByCustomer(products: PickingProduct[]): PickingCustomer[] {
  const customers = new Map<string, PickingCustomer>();
  for (const product of products) {
    for (const line of product.lines) {
      const customer =
        customers.get(line.key) ??
        ({
          key: line.key,
          customerCode: line.customerCode,
          customerName: line.customerName,
          branchName: line.branchName,
          note: null,
          items: [],
        } satisfies PickingCustomer);
      customers.set(line.key, customer);
      if (!customer.note && line.note) customer.note = line.note;
      customer.items.push({
        productId: product.productId,
        categoryName: product.categoryName,
        productName: product.productName,
        sku: product.sku,
        unit: product.unit,
        qty: line.qty,
      });
    }
  }
  return [...customers.values()].sort(byCustomerCode);
}

export interface PickingRound {
  round: RoundId;
  products: PickingProduct[];
  customersCount: number;
}

/**
 * נתוני דף ליקוט להעמסה (PRD §4.11): לכל סבב — מוצר אחרי מוצר, ובכל מוצר הלקוחות שהזמינו אותו
 * (הגיליון הופך את זה לקוביית לקוח עם pickingByCustomer). המוצרים לפי מחלקה (סדר DEPARTMENTS)
 * ואז לפי סדר הקטלוג; הלקוחות לפי קוד לקוח. שתי הזמנות של אותו לקוח ואותו סניף מתאחדות לשורה.
 * מוצר שנמחק מהקטלוג אחרי שהוזמן עדיין צריך להיות מועמס — הוא בסוף, תחת "אחר".
 */
export function buildPickingReport(views: AdminOrderView[]): PickingRound[] {
  const catalogOrder = catalogIndex();
  const departmentRank = (id: DepartmentId) => DEPARTMENTS.findIndex((d) => d.id === id);

  const byRound = new Map<RoundId, Map<string, PickingProduct>>();
  const customersByRound = new Map<RoundId, Set<string>>();
  for (const view of views) {
    const round = view.order.round;
    const products = byRound.get(round) ?? new Map<string, PickingProduct>();
    byRound.set(round, products);
    const key = pickingCustomerKey(view);
    for (const line of view.order.lines) {
      if (line.qty <= 0) continue;
      const catalogProduct = findProduct(line.productId);
      const product =
        products.get(line.productId) ??
        ({
          productId: line.productId,
          productName: line.productName,
          sku: line.sku,
          unit: line.unit,
          imageUrl: catalogProduct?.imageUrl,
          categoryName: catalogOrder.get(line.productId)?.categoryName ?? OTHER_CATEGORY,
          department: catalogProduct?.department ?? "none",
          total: 0,
          lines: [],
        } satisfies PickingProduct);
      products.set(line.productId, product);
      product.total += line.qty;
      const existing = product.lines.find((l) => l.key === key);
      if (existing) {
        existing.qty += line.qty;
        if (view.order.note && existing.note !== view.order.note)
          existing.note = existing.note ? `${existing.note} · ${view.order.note}` : view.order.note;
      } else {
        product.lines.push({
          key,
          customerCode: view.customerCode,
          customerName: view.customerName,
          branchName: view.order.branch?.name ?? null,
          note: view.order.note,
          qty: line.qty,
        });
      }
      const customers = customersByRound.get(round) ?? new Set<string>();
      customers.add(key);
      customersByRound.set(round, customers);
    }
  }

  const order = (p: PickingProduct) => catalogOrder.get(p.productId)?.index ?? Number.MAX_SAFE_INTEGER;

  return [...byRound.entries()]
    .filter(([, products]) => products.size > 0)
    .sort(([a], [b]) => ROUNDS.findIndex((r) => r.id === a) - ROUNDS.findIndex((r) => r.id === b))
    .map(([round, products]) => {
      const list = [...products.values()].sort((a, b) => {
        // מוצר שנמחק מהקטלוג (אין לו סדר) — בסוף, אחרי כל המחלקות.
        const aKnown = catalogOrder.has(a.productId) ? 0 : 1;
        const bKnown = catalogOrder.has(b.productId) ? 0 : 1;
        return (
          aKnown - bKnown ||
          departmentRank(a.department) - departmentRank(b.department) ||
          order(a) - order(b) ||
          a.productName.localeCompare(b.productName, "he")
        );
      });
      for (const p of list) p.lines.sort(byCustomerCode);
      return {
        round,
        products: list,
        customersCount: customersByRound.get(round)?.size ?? 0,
      };
    });
}
