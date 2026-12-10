import { catalogCategories, departmentLabel, type Unit } from "@/data/catalog";
import { describeGroup } from "@/lib/admin/customer-groups";
import { contentBox, type PageSpec } from "@/lib/admin/print-page";
import {
  pickingByCustomer,
  type PickingCustomer,
  type PickingCustomerItem,
  type PickingProduct,
  type PickingRound,
} from "@/lib/admin/reports";

/**
 * דוח "מוצר+לקוח" (החלטה 40) — טבלה כמו הדפים הידניים של המאפייה: שורה לכל לקוח, עמודה לכל
 * מוצר, ושורת סה״כ. בסבב יש 85–100 מוצרים, ולכן אין טבלה אחת: הלקוחות מתקבצים לבלוקים של
 * לקוחות שהזמינו מוצרים דומים, ובכל בלוק רק העמודות של המוצרים שלו. הבלוקים ממשיכים ברצף, אחד
 * מתחת לשני באותו דף; העוגות והמאפים בדף נפרד.
 * בלוק שלא נכנס ברוחב הדף: מוצרים שרק לקוח אחד בבלוק הזמין עוברים לטקסט בעמודת "שונות" בשורה
 * שלו; ואם גם זה לא מספיק — הטבלה ממשיכה מתחת עם שאר המוצרים. אף מוצר לא נחתך.
 */

/** מידות הטבלה במ״מ. הגיליון מצייר בדיוק בהן (גובה שורה קבוע), כדי שהחלוקה לדפים כאן תתאים
 *  למה שמודפס. */
export const MATRIX_MM = {
  customerCol: 52,
  qtyCol: 11.5,
  miscCol: 50,
  /** שורת הכותרת: קוד המוצר והשם, מסובב (14pt — עד 2 שורות בעמודה; 38 ולא 36 כדי שהשמות ייכנסו). */
  head: 38,
  /** עמודה עם שם ישר, 12pt (מילה בשורה — כמעט כל מילה נכנסת). */
  flatQtyCol: 17,
  /** כותרת ישרה: שורת שם (12pt × 1.05), עד 5 שורות, + שורת המק״ט וריווח. */
  flatLine: 4.45,
  flatMaxLines: 5,
  flatHeadExtra: 6.5,
  row: 7.5,
  total: 7.5,
  /** הערת הזמנה: שורה מתחת ללקוח, לכל רוחב הטבלה. */
  noteFrame: 2.5,
  noteLine: 5.4,
  /** טקסט בעמודת "שונות" (11pt). */
  miscLine: 5,
  /** בין טבלה לטבלה באותו דף. */
  gap: 5,
  /** כותרת הדף (~12) ותיבת ההערות (~28) בכל דף, ומרווח ביטחון. */
  pageChrome: 43,
} as const;

/** תווים בשורה: "שונות" (11pt, ~2 מ״מ לתו — הערכה זהירה), הערה (12pt מודגש, ~2.4 מ״מ לתו). */
const MISC_CHARS_PER_LINE = Math.floor(MATRIX_MM.miscCol / 2.2);
const NOTE_MM_PER_CHAR = 2.4;

export interface MatrixColumn {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
}

export interface MatrixRow {
  customer: PickingCustomer;
  qty: Map<string, number>;
  /** מוצרים שעברו לעמודת "שונות" (רק בחלק הראשון של הבלוק). */
  misc: PickingCustomerItem[];
  /** גובה השורה (גבוהה מהרגיל כש"שונות" נשבר לכמה שורות), וגובה שורת ההערה מתחתיה (0 בלי הערה). */
  heightMm: number;
  noteMm: number;
}

/** טבלה: בלוק של לקוחות דומים, או המשך שלו עם עוד מוצרים (`part` > 1). */
export interface MatrixTable {
  key: string;
  label: string;
  columns: MatrixColumn[];
  showMisc: boolean;
  rows: MatrixRow[];
  totals: Map<string, number>;
  part: number;
  parts: number;
  /** רוחב הטבלה בהדפסה. */
  widthMm: number;
  /** בהדפסה: כמה עמודות ראשונות עם שם ישר (12pt, `flatQtyCol`); השאר מסובבות — כמה שצריך כדי
   *  שהטבלה תיכנס לרוחב הדף. */
  flatCount: number;
  /** גובה שורת הכותרת בהדפסה: `head` כשיש עמודה מסובבת, לפי השם הארוך ביותר כשכולן ישרות. */
  headMm: number;
}

/** חלק מטבלה בדף: השורות שנכנסו. `continued` — המשך מהדף הקודם; `last` — עם שורת הסה״כ. */
export interface MatrixPiece {
  table: MatrixTable;
  rows: MatrixRow[];
  continued: boolean;
  last: boolean;
}

/** כמה עמודות מוצר נכנסות ברוחב הדף — בלי עמודת "שונות" ועם — ורוחב הדף עצמו. */
export function matrixCapacity(spec: PageSpec): {
  plain: number;
  withMisc: number;
  widthMm: number;
} {
  const width = contentBox(spec).widthMm - 2;
  return {
    widthMm: width,
    plain: Math.floor((width - MATRIX_MM.customerCol) / MATRIX_MM.qtyCol),
    withMisc: Math.floor((width - MATRIX_MM.customerCol - MATRIX_MM.miscCol) / MATRIX_MM.qtyCol),
  };
}

interface Cluster {
  members: number[];
  products: Set<string>;
}

/**
 * קיבוץ הלקוחות לבלוקים: כל פעם מאחדים את שני הבלוקים שהמוצרים שלהם הכי חופפים (Jaccard על
 * איחוד המוצרים; בשוויון — האיחוד הקטן יותר, ואז לפי סדר הלקוחות), כל עוד הבלוק המאוחד נכנס
 * ברוחב הדף. גם בלוקים בלי מוצר משותף מתאחדים בסוף, אם יש מקום — כל בלוק עולה שורת כותרת גבוהה.
 * דטרמיניסטי: אותן הזמנות → אותה חלוקה.
 */
function clusterCustomers(customers: PickingCustomer[], capacity: number): number[][] {
  const clusters: Cluster[] = customers.map((c, i) => ({
    members: [i],
    products: new Set(c.items.map((item) => item.productId)),
  }));
  for (;;) {
    let best: { a: number; b: number; score: number; size: number } | null = null;
    for (let a = 0; a < clusters.length; a++) {
      for (let b = a + 1; b < clusters.length; b++) {
        const x = clusters[a];
        const y = clusters[b];
        if (!x || !y) continue;
        let shared = 0;
        for (const p of x.products) if (y.products.has(p)) shared++;
        const size = x.products.size + y.products.size - shared;
        if (size > capacity) continue;
        const score = shared / size;
        if (!best || score > best.score || (score === best.score && size < best.size))
          best = { a, b, score, size };
      }
    }
    if (!best) break;
    const x = clusters[best.a];
    const y = clusters[best.b];
    if (!x || !y) break;
    clusters[best.a] = {
      members: [...x.members, ...y.members].sort((m, n) => m - n),
      products: new Set([...x.products, ...y.products]),
    };
    clusters.splice(best.b, 1);
  }
  return clusters.map((c) => c.members);
}

function rowHeight(misc: PickingCustomerItem[]): number {
  if (misc.length === 0) return MATRIX_MM.row;
  const chars = misc.reduce((sum, item) => sum + item.productName.length + 6, 0);
  return Math.max(MATRIX_MM.row, 2 + Math.ceil(chars / MISC_CHARS_PER_LINE) * MATRIX_MM.miscLine);
}

/** שורות שם המוצר בכותרת ישרה: מילה בשורה (הערכה זהירה — מילים קצרות לפעמים חולקות שורה). */
function flatNameLines(column: MatrixColumn): number {
  const name = `${column.productName}${column.unit === "kg" && !column.productName.includes("משקל") ? " (ק״ג)" : ""}`;
  return Math.min(MATRIX_MM.flatMaxLines, name.split(/\s+/).filter(Boolean).length);
}

function noteHeight(note: string | null, widthMm: number): number {
  if (!note) return 0;
  const perLine = Math.max(20, Math.floor(widthMm / NOTE_MM_PER_CHAR));
  return MATRIX_MM.noteFrame + Math.ceil((note.length + 8) / perLine) * MATRIX_MM.noteLine;
}

/** טבלאות של בלוק אחד: העמודות לפי סדר הקטלוג, "שונות" אם צריך, והמשכים אם עדיין לא נכנס. */
function blockTables(
  key: string,
  label: string,
  members: PickingCustomer[],
  rank: (productId: string) => number,
  capacity: { plain: number; withMisc: number; widthMm: number },
): MatrixTable[] {
  const columnsById = new Map<string, MatrixColumn>();
  const buyers = new Map<string, number>();
  for (const customer of members) {
    for (const item of customer.items) {
      columnsById.set(item.productId, {
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        unit: item.unit,
      });
      buyers.set(item.productId, (buyers.get(item.productId) ?? 0) + 1);
    }
  }
  const all = [...columnsById.values()].sort((a, b) => rank(a.productId) - rank(b.productId));

  // "שונות" רק כשהבלוק רחב מהדף: מוצרים של לקוח יחיד, מסוף הסדר, עד שנכנס (או עד שנגמרים).
  const moved = new Set<string>();
  if (all.length > capacity.plain) {
    const solo = all.filter((c) => buyers.get(c.productId) === 1);
    for (const c of solo.slice(-(all.length - capacity.withMisc))) moved.add(c.productId);
  }
  const main = all.filter((c) => !moved.has(c.productId));
  const showMisc = moved.size > 0;
  const chunks: MatrixColumn[][] = [];
  for (let i = 0; i < main.length || chunks.length === 0;) {
    const size = chunks.length === 0 && showMisc ? capacity.withMisc : capacity.plain;
    chunks.push(main.slice(i, i + size));
    i += size;
  }

  return chunks.map((columns, c) => {
    const ids = new Set(columns.map((col) => col.productId));
    const misc = c === 0 && showMisc;
    const fixedMm = MATRIX_MM.customerCol + (misc ? MATRIX_MM.miscCol : 0);
    // כמה שיותר עמודות ישרות מההתחלה (המוצרים העיקריים), והאחרונות מסובבות כדי להיכנס לרוחב.
    const flatCount = Math.max(
      0,
      Math.min(
        columns.length,
        Math.floor(
          (capacity.widthMm - fixedMm - columns.length * MATRIX_MM.qtyCol) /
            (MATRIX_MM.flatQtyCol - MATRIX_MM.qtyCol),
        ),
      ),
    );
    const widthMm =
      fixedMm + flatCount * MATRIX_MM.flatQtyCol + (columns.length - flatCount) * MATRIX_MM.qtyCol;
    const headMm =
      flatCount === columns.length
        ? MATRIX_MM.flatHeadExtra +
          MATRIX_MM.flatLine * Math.max(1, ...columns.map((col) => flatNameLines(col)))
        : MATRIX_MM.head;
    const totals = new Map<string, number>();
    const rows = members.flatMap((customer): MatrixRow[] => {
      const qty = new Map<string, number>();
      for (const item of customer.items) {
        if (!ids.has(item.productId)) continue;
        qty.set(item.productId, (qty.get(item.productId) ?? 0) + item.qty);
        totals.set(item.productId, (totals.get(item.productId) ?? 0) + item.qty);
      }
      const miscItems = misc ? customer.items.filter((item) => moved.has(item.productId)) : [];
      if (qty.size === 0 && miscItems.length === 0) return [];
      return [
        {
          customer,
          qty,
          misc: miscItems,
          heightMm: rowHeight(miscItems),
          // ההערה בחלק הראשון של הבלוק בלבד.
          noteMm: c === 0 ? noteHeight(customer.note, widthMm) : 0,
        },
      ];
    });
    return {
      key: `${key}-${c}`,
      label,
      columns,
      showMisc: misc,
      rows,
      totals,
      part: c + 1,
      parts: chunks.length,
      widthMm,
      flatCount,
      headMm,
    };
  });
}

/**
 * הטבלאות של מוצרים (בדרך כלל סבב אחד, בלי העוגות — או רק העוגות): לקוחות לפי קוד, מקובצים
 * לבלוקים; הבלוקים לפי הקטגוריה המובילה שלהם בקטלוג, ואז לפי הלקוח הראשון — סדר יציב מיום ליום.
 * `label` — כותרת קבועה לכל הבלוקים (עוגות); בלי — הקטגוריות הבולטות של כל בלוק.
 */
export function buildMatrixTables(
  products: PickingProduct[],
  spec: PageSpec,
  categoryOrder: string[],
  keyPrefix: string,
  label?: string | undefined,
): MatrixTable[] {
  const customers = pickingByCustomer(products);
  const order = new Map(products.map((p, i) => [p.productId, i]));
  const rank = (productId: string) => order.get(productId) ?? Number.MAX_SAFE_INTEGER;
  const capacity = matrixCapacity(spec);
  return clusterCustomers(customers, capacity.plain)
    .map((members) => {
      const list = members.flatMap((i) => customers[i] ?? []);
      return { list, ...describeGroup(list, categoryOrder), first: members[0] ?? 0 };
    })
    .sort((p, q) => p.dominant - q.dominant || p.first - q.first)
    .flatMap((block, b) =>
      blockTables(`${keyPrefix}-${b}`, label ?? block.label, block.list, rank, capacity),
    );
}

/** הטבלאות של סבב: המוצרים הרגילים, והעוגות והמאפים בנפרד (בדף משלהן). */
export function roundMatrix(
  round: PickingRound,
  spec: PageSpec,
): { main: MatrixTable[]; cakes: MatrixTable[] } {
  const categoryOrder = catalogCategories().map((c) => c.name);
  return {
    main: buildMatrixTables(
      round.products.filter((p) => p.department !== "cakes"),
      spec,
      categoryOrder,
      `${round.round}-main`,
    ),
    cakes: buildMatrixTables(
      round.products.filter((p) => p.department === "cakes"),
      spec,
      categoryOrder,
      `${round.round}-cakes`,
      departmentLabel("cakes"),
    ),
  };
}

/** טבלה עד כמה שורות לא מתפצלת בין דפים; וטבלה שמתפצלת — לפחות כמה שורות בכל צד. */
const KEEP_WHOLE_ROWS = 8;
const MIN_SPLIT_ROWS = 3;

/**
 * חלוקת הטבלאות לדפים, ברצף: טבלה מתחילה מתחת לקודמת אם נכנסות בה לפחות הכותרת ושורה אחת;
 * טבלה שנגמר לה המקום ממשיכה בדף הבא עם הכותרת שוב ("המשך"). שורת הסה״כ תמיד עם השורה האחרונה.
 */
export function paginateMatrix(tables: MatrixTable[], spec: PageSpec): MatrixPiece[][] {
  const body = contentBox(spec).heightMm - MATRIX_MM.pageChrome;
  const pages: MatrixPiece[][] = [];
  let page: MatrixPiece[] = [];
  let used = 0;
  const closePage = () => {
    if (page.length) pages.push(page);
    page = [];
    used = 0;
  };
  const rowMm = (row: MatrixRow) => row.heightMm + row.noteMm;
  for (const table of tables) {
    let i = 0;
    let continued = false;
    // טבלה קטנה שלא נכנסת במקום שנשאר — עוברת שלמה לדף הבא, במקום להתפצל לשני דפים.
    const whole =
      table.headMm + table.rows.reduce((sum, row) => sum + rowMm(row), 0) + MATRIX_MM.total;
    if (
      page.length &&
      table.rows.length <= KEEP_WHOLE_ROWS &&
      whole <= body &&
      used + MATRIX_MM.gap + whole > body
    )
      closePage();
    while (i < table.rows.length) {
      const first = table.rows[i];
      if (!first) break;
      const gap = page.length ? MATRIX_MM.gap : 0;
      // כדי להתחיל (או להמשיך) כאן צריך מקום לכותרת ולפחות 3 שורות (או כל מה שנשאר, עם הסה״כ).
      const start = table.rows.slice(i, i + MIN_SPLIT_ROWS);
      const need =
        table.headMm +
        start.reduce((sum, row) => sum + rowMm(row), 0) +
        (i + start.length === table.rows.length ? MATRIX_MM.total : 0);
      if (page.length && used + gap + need > body) {
        closePage();
        continue;
      }
      let height = used + gap + table.headMm;
      const rows: MatrixRow[] = [];
      while (i < table.rows.length) {
        const row = table.rows[i];
        if (!row) break;
        const extra = rowMm(row) + (i === table.rows.length - 1 ? MATRIX_MM.total : 0);
        if (rows.length && height + extra > body) break;
        rows.push(row);
        height += rowMm(row);
        i++;
      }
      const last = i === table.rows.length;
      if (last) height += MATRIX_MM.total;
      page.push({ table, rows, continued, last });
      used = height;
      continued = true;
      if (!last) closePage();
    }
  }
  closePage();
  return pages;
}

/** כמות בתא: בלי יחידה (הכותרת אומרת ק״ג), ספרה אחת אחרי הנקודה. */
export function matrixQty(qty: number | undefined): string {
  if (!qty) return "";
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 10) / 10);
}
