import { catalogCategories, type Unit } from "@/data/catalog";
import { describeGroup } from "@/lib/admin/customer-groups";
import { contentBox, type PageSpec } from "@/lib/admin/print-page";
import {
  pickingByCustomer,
  shortName,
  type PickingCustomer,
  type PickingCustomerItem,
  type PickingProduct,
  type PickingRound,
} from "@/lib/admin/reports";

/**
 * דוח "מוצר+לקוח" (החלטה 40) — טבלה כמו הדפים הידניים של המאפייה: שורה לכל לקוח, עמודה לכל
 * מוצר, ושורת סה״כ. בסבב יש 85–100 מוצרים, ולכן אין טבלה אחת: הלקוחות מתקבצים לבלוקים של
 * לקוחות שהזמינו מוצרים דומים, ובכל בלוק רק העמודות של המוצרים שלו. הבלוקים ממשיכים ברצף, אחד
 * מתחת לשני באותו דף; העוגות והמאפים בדף נפרד — טבלה לכל קטגוריה, 18pt (ראו `CAKES_MM`).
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
  /** בהדפסה כל שורה (וגם הסה״כ) גבוהה ב-0.2 מ״מ מהגובה שלה — קווי הטבלה (נמדד, 2026-12-13). */
  rowEdge: 0.2,
  /** כותרת הדף והרווח מתחתיה, והמקום להערות (15) — נמדד בדף 28.2 (2026-12-13) — ומרווח ביטחון. */
  pageChrome: 29.5,
} as const;

/** תווים בשורה: "שונות" (11pt, ~2 מ״מ לתו — הערכה זהירה), הערה (12pt מודגש, ~2.4 מ״מ לתו). */
const MISC_CHARS_PER_LINE = Math.floor(MATRIX_MM.miscCol / 2.2);
const NOTE_MM_PER_CHAR = 2.4;

/**
 * הדף של העוגות והמאפים — לעובד כבד ראייה: טבלה לכל קטגוריה (בסדר `CAKES_ORDER`), הכול 18pt,
 * שם המוצר תמיד ישר. גודל קבוע — ואם לא נכנס, עוד דף. טבלאות קטנות זו לצד זו.
 */
export const CAKES_MM = {
  customerCol: 66,
  /** עמודת מוצר: המילה הארוכה בשמות ("קוראסון", 7 אותיות) ב-18pt מודגש. */
  qtyCol: 25.5,
  /** שורת שם בכותרת (18pt × 1.05), ושורת המק״ט (12pt) והריווח. */
  headLine: 6.7,
  headExtra: 8,
  /** עמודת הלקוח בכותרת: שם הקטגוריה (18pt — שורות לפי האורך) ושורת "לקוח" (14pt) והריווח. */
  headTitleExtra: 9,
  row: 9.5,
  total: 9.5,
  noteFrame: 3,
  noteLine: 8,
  noteMmPerChar: 3.6,
  /** בין טבלאות — מתחת וגם לצד. */
  gap: 8,
  /** כותרת הדף (~12) ומרווח ביטחון — בלי המקום להערות (המקום לטבלאות). */
  pageChrome: 15,
} as const;

/** סדר הטבלאות בדף העוגות (שמות הקטגוריות בקטלוג). קטגוריה שלא ברשימה — בסוף, לפי הקטלוג. */
export const CAKES_ORDER = [
  "עוגות בוקר",
  "שמרים ובורקסים במשקל",
  "פסי שמרים",
  "עוגות בחושות",
  "קפואים במשקל",
  "עוגות בוקר קפואים",
  "סופגניה",
];

/** שם המוצר בכותרת: "(ק״ג)" כשהיחידה ק״ג והשם לא אומר את זה כבר ("קטן במשקל"). */
export function columnName(column: MatrixColumn): string {
  return `${column.productName}${column.unit === "kg" && !column.productName.includes("משקל") ? " (ק״ג)" : ""}`;
}

/** הערכת שורות של שם ישר בעמודה: מילים שלמות, כמה שנכנסות בשורה (תו ~0.62em — הערכה זהירה). */
function wrappedLines(text: string, widthMm: number, emMm: number): number {
  const charMm = 0.62 * emMm;
  const spaceMm = 0.3 * emMm;
  let lines = 0;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = word.length * charMm;
    if (lines > 0 && used + spaceMm + w <= widthMm) used += spaceMm + w;
    else {
      lines += Math.max(1, Math.ceil(w / widthMm));
      used = w % widthMm || widthMm;
    }
  }
  return Math.max(1, lines);
}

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
  /** טבלה של דף העוגות: 18pt, מידות `CAKES_MM` (בהדפסה). */
  large: boolean;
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
  return Math.min(MATRIX_MM.flatMaxLines, columnName(column).split(/\s+/).filter(Boolean).length);
}

/**
 * הערת ההזמנה בטבלה — עם הקוד והשם של הלקוח, כי היא בשורה לכל רוחב הטבלה ובלי זה לא ברור
 * אם היא של הלקוח שמעליה או שמתחתיה (בקשת גילי, 2026-12-10).
 */
export function noteText(customer: PickingCustomer): string {
  const who = [
    customer.customerCode,
    `${customer.branchName ? `${customer.branchName} · ` : ""}${shortName(customer.customerName)}`,
  ]
    .filter(Boolean)
    .join(" ");
  return `הערה ל-${who}: ${customer.note ?? ""}`;
}

function noteHeight(customer: PickingCustomer, widthMm: number): number {
  if (!customer.note) return 0;
  const perLine = Math.max(20, Math.floor(widthMm / NOTE_MM_PER_CHAR));
  // + 3 תווים לאייקון
  return (
    MATRIX_MM.noteFrame + Math.ceil((noteText(customer).length + 3) / perLine) * MATRIX_MM.noteLine
  );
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
          noteMm: c === 0 ? noteHeight(customer, widthMm) : 0,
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
      large: false,
    };
  });
}

/**
 * הטבלאות של מוצרים (בדרך כלל סבב אחד, בלי העוגות): לקוחות לפי קוד, מקובצים לבלוקים; הבלוקים
 * לפי הקטגוריה המובילה שלהם בקטלוג, ואז לפי הלקוח הראשון — סדר יציב מיום ליום. הכותרת של כל
 * בלוק — הקטגוריות הבולטות שלו.
 */
export function buildMatrixTables(
  products: PickingProduct[],
  spec: PageSpec,
  categoryOrder: string[],
  keyPrefix: string,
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
      blockTables(`${keyPrefix}-${b}`, block.label, block.list, rank, capacity),
    );
}

/**
 * הטבלאות של דף העוגות והמאפים: טבלה לכל קטגוריה (בסדר `CAKES_ORDER`), הלקוחות לפי קוד, המוצרים
 * לפי סדר הקטלוג. בגודל 18pt קבוע — טבלה רחבה מהדף ממשיכה בטבלה מתחת עם שאר המוצרים.
 */
export function buildCakesTables(
  products: PickingProduct[],
  spec: PageSpec,
  keyPrefix: string,
): MatrixTable[] {
  const known = (name: string) => {
    const i = CAKES_ORDER.indexOf(name);
    return i === -1 ? CAKES_ORDER.length : i;
  };
  const categories = [...new Set(products.map((p) => p.categoryName))];
  // יציב: לפי הרשימה, ומה שלא ברשימה — לפי הסדר שהגיע (הקטלוג).
  categories.sort((a, b) => known(a) - known(b));
  const perTable = Math.max(
    1,
    Math.floor((matrixCapacity(spec).widthMm - CAKES_MM.customerCol) / CAKES_MM.qtyCol),
  );
  const emMm = 18 * 0.3528;
  return categories.flatMap((category, c) => {
    const inCategory = products.filter((p) => p.categoryName === category);
    const members = pickingByCustomer(inCategory);
    const all: MatrixColumn[] = inCategory.map((p) => ({
      productId: p.productId,
      productName: p.productName,
      sku: p.sku,
      unit: p.unit,
    }));
    const chunks: MatrixColumn[][] = [];
    for (let i = 0; i < all.length; i += perTable) chunks.push(all.slice(i, i + perTable));
    return chunks.map((columns, part): MatrixTable => {
      const ids = new Set(columns.map((col) => col.productId));
      const widthMm = CAKES_MM.customerCol + columns.length * CAKES_MM.qtyCol;
      const lines = Math.max(
        ...columns.map((col) => wrappedLines(columnName(col), CAKES_MM.qtyCol - 1, emMm)),
      );
      // הכותרת של עמודת הלקוח: "שם · חלק 1 מתוך 2 · המשך" (ההמשך — הערכה זהירה, אולי לא יקרה).
      const title = [
        category,
        chunks.length > 1 ? `חלק ${part + 1} מתוך ${chunks.length}` : null,
        "המשך",
      ]
        .filter(Boolean)
        .join(" · ");
      const headMm = Math.max(
        CAKES_MM.headTitleExtra +
          CAKES_MM.headLine * wrappedLines(title, CAKES_MM.customerCol - 3, emMm),
        CAKES_MM.headExtra + CAKES_MM.headLine * lines,
      );
      const totals = new Map<string, number>();
      const rows = members.flatMap((customer): MatrixRow[] => {
        const qty = new Map<string, number>();
        for (const item of customer.items) {
          if (!ids.has(item.productId)) continue;
          qty.set(item.productId, (qty.get(item.productId) ?? 0) + item.qty);
          totals.set(item.productId, (totals.get(item.productId) ?? 0) + item.qty);
        }
        if (qty.size === 0) return [];
        return [
          {
            customer,
            qty,
            misc: [],
            heightMm: CAKES_MM.row,
            // ההערה בחלק הראשון של הטבלה בלבד.
            noteMm:
              part === 0 && customer.note
                ? CAKES_MM.noteFrame +
                  Math.ceil(
                    (noteText(customer).length + 3) /
                      Math.max(10, Math.floor(widthMm / CAKES_MM.noteMmPerChar)),
                  ) *
                    CAKES_MM.noteLine
                : 0,
          },
        ];
      });
      return {
        key: `${keyPrefix}-${c}-${part}`,
        label: category,
        columns,
        showMisc: false,
        rows,
        totals,
        part: part + 1,
        parts: chunks.length,
        widthMm,
        flatCount: columns.length,
        headMm,
        large: true,
      };
    });
  });
}

/** הטבלאות של סבב: המוצרים הרגילים, והעוגות והמאפים בנפרד (בדף משלהן). */
export function roundMatrix(
  round: PickingRound,
  spec: PageSpec,
): { main: MatrixTable[]; cakes: MatrixTable[] } {
  return {
    main: buildMatrixTables(
      round.products.filter((p) => p.department !== "cakes"),
      spec,
      catalogCategories().map((c) => c.name),
      `${round.round}-main`,
    ),
    cakes: buildCakesTables(
      round.products.filter((p) => p.department === "cakes"),
      spec,
      `${round.round}-cakes`,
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
  const rowMm = (row: MatrixRow) =>
    row.heightMm + row.noteMm + MATRIX_MM.rowEdge * (row.noteMm ? 2 : 1);
  const totalMm = MATRIX_MM.total + MATRIX_MM.rowEdge;
  for (const table of tables) {
    let i = 0;
    let continued = false;
    // טבלה קטנה שלא נכנסת במקום שנשאר — עוברת שלמה לדף הבא, במקום להתפצל לשני דפים.
    const whole = table.headMm + table.rows.reduce((sum, row) => sum + rowMm(row), 0) + totalMm;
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
        (i + start.length === table.rows.length ? totalMm : 0);
      if (page.length && used + gap + need > body) {
        closePage();
        continue;
      }
      let height = used + gap + table.headMm;
      const rows: MatrixRow[] = [];
      while (i < table.rows.length) {
        const row = table.rows[i];
        if (!row) break;
        const extra = rowMm(row) + (i === table.rows.length - 1 ? totalMm : 0);
        if (rows.length && height + extra > body) break;
        rows.push(row);
        height += rowMm(row);
        i++;
      }
      const last = i === table.rows.length;
      if (last) height += totalMm;
      page.push({ table, rows, continued, last });
      used = height;
      continued = true;
      if (!last) closePage();
    }
  }
  closePage();
  return pages;
}

/** גובה חלק של טבלה גדולה (עוגות): כותרת, השורות וההערות, וסה״כ בחלק האחרון. */
function largeHeight(table: MatrixTable, rows: MatrixRow[], last: boolean): number {
  return (
    table.headMm +
    rows.reduce((sum, row) => sum + row.heightMm + row.noteMm, 0) +
    (last ? CAKES_MM.total : 0)
  );
}

/**
 * חלוקת טבלאות דף העוגות לדפים: כל דף — "מדפים" של טבלאות, ובכל מדף טבלאות זו לצד זו (מימין
 * לשמאל) כל עוד נכנסות ברוחב ובגובה. טבלה לא מתפצלת בין דפים — עוברת שלמה לדף הבא; רק טבלה
 * שגבוהה מדף שלם מתחלקת לחלקים שווים בערך (כל חלק בדף משלו, עם הכותרת שוב).
 */
export function paginateLarge(tables: MatrixTable[], spec: PageSpec): MatrixPiece[][][] {
  const body = contentBox(spec).heightMm - CAKES_MM.pageChrome;
  const width = matrixCapacity(spec).widthMm;
  const pieces: MatrixPiece[] = tables.flatMap((table): MatrixPiece[] => {
    if (largeHeight(table, table.rows, true) <= body)
      return [{ table, rows: table.rows, continued: false, last: true }];
    // הכי מעט חלקים שכל אחד נכנס בדף.
    for (let n = 2; n <= table.rows.length; n++) {
      const size = Math.ceil(table.rows.length / n);
      const chunks: MatrixRow[][] = [];
      for (let i = 0; i < table.rows.length; i += size) chunks.push(table.rows.slice(i, i + size));
      if (chunks.every((rows, i) => largeHeight(table, rows, i === chunks.length - 1) <= body))
        return chunks.map((rows, i) => ({
          table,
          rows,
          continued: i > 0,
          last: i === chunks.length - 1,
        }));
    }
    return table.rows.map((row, i) => ({
      table,
      rows: [row],
      continued: i > 0,
      last: i === table.rows.length - 1,
    }));
  });

  const pages: MatrixPiece[][][] = [];
  let page: MatrixPiece[][] = [];
  let shelf: MatrixPiece[] = [];
  let top = 0; // איפה המדף הנוכחי מתחיל
  let shelfW = 0;
  let shelfH = 0;
  for (const piece of pieces) {
    const w = piece.table.widthMm;
    const h = largeHeight(piece.table, piece.rows, piece.last);
    if (shelf.length && shelfW + CAKES_MM.gap + w <= width && top + Math.max(shelfH, h) <= body) {
      shelf.push(piece);
      shelfW += CAKES_MM.gap + w;
      shelfH = Math.max(shelfH, h);
      continue;
    }
    if (shelf.length) page.push(shelf);
    top = shelf.length ? top + shelfH + CAKES_MM.gap : 0;
    if (page.length && top + h > body) {
      pages.push(page);
      page = [];
      top = 0;
    }
    shelf = [piece];
    shelfW = w;
    shelfH = h;
  }
  if (shelf.length) page.push(shelf);
  if (page.length) pages.push(page);
  return pages;
}

/** כמות בתא: בלי יחידה (הכותרת אומרת ק״ג), ספרה אחת אחרי הנקודה. */
export function matrixQty(qty: number | undefined): string {
  if (!qty) return "";
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 10) / 10);
}
