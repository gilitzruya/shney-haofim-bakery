import {
  filterLineMm,
  layoutPieces,
  type BlockRows,
  type PageSpec,
  type Piece,
} from "@/lib/admin/print-page";
import type {
  PickingCustomer,
  PickingCustomerItem,
  PickingLine,
  PickingProduct,
} from "@/lib/admin/reports";

/**
 * קיבוץ לקוחות דומים לדפי ליקוט (PRD §4.11, החלטה 32): כל קבוצה מודפסת בדף משלה, כמו הדפים
 * הידניים של המאפייה (מלונות / בגטים ולחמניות / פרנות). הקיבוץ דינמי — לפי מה שהוזמן היום:
 *  1. "סוגי לקוחות": פרופיל לכל לקוח = כמה מוצרים הזמין מכל קטגוריה; דמיון = cosine בין
 *     הפרופילים; איחוד הקבוצות הדומות ביותר כל עוד הדמיון מעל הסף.
 *  2. סוג שלא נכנס בדף אחד מתחלק למספר הדפים המינימלי, לתתי-קבוצות דומות. "נכנס בדף" = נכנס
 *     בטורי הדף (cubeGrid) כמו ש-layoutColumns מסדר אותם.
 *  3. דף קטן (פחות מחצי דף) מצטרף לדף הדומה ביותר שיש בו מקום — בלי דפים ריקים.
 * דטרמיניסטי: אותן הזמנות → אותה חלוקה. שוויון נשבר לפי סדר הלקוחות שהתקבל (לפי קוד).
 */

/** גובה כותרת לקוח (16pt) + הרווח עד הלקוח הבא, ביחידות של שורת מוצר בדף (14pt). */
const HEADER_ROWS = 3.5;

/** קוביות בדף ליקוט לרוחב (שוליים 10 מ״מ): כמה טורים, וכמה שורות מוצר (14pt) בכל טור אחרי כותרת
 *  הדף והמקום להערות. A4: נמדד ~24.3 עם תיבת הערות של ~28 מ״מ; המקום להערות ירד ל-15 מ״מ
 *  (2026-12-13) — עוד ~2 שורות, ומוסיפים שורה אחת: 26 משאיר מרווח ביטחון של כשורה וחצי (הרווח
 *  שאחרי הקובייה האחרונה בטור לא מודפס, last:mb-0). A3: 87 מ״מ גבוה יותר (כ-14 שורות של 6.2 מ״מ),
 *  ו-4 טורים ברוחב קרוב לטור של A4 (החלטה 40). */
export interface CubeGrid {
  columns: number;
  columnRows: number;
}

export function cubeGrid(spec: PageSpec): CubeGrid {
  const grid = spec.paper === "A3" ? { columns: 4, columnRows: 39 } : { columns: 3, columnRows: 26 };
  // שורת הסינון מתחת לכותרת הדף לוקחת מהטור (שורת מוצר 14pt ≈ 6.2 מ״מ).
  return spec.filter
    ? { ...grid, columnRows: grid.columnRows - Math.ceil(filterLineMm(spec) / ROW_MM) }
    : grid;
}

/** גובה שורת מוצר בקובייה (14pt), במ״מ. */
const ROW_MM = 6.2;

const MIN_SIMILARITY = 0.4;
const SMALL_SHARE = 0.5;

/** מוצרי הלקוח מקובצים לפי שם הקטגוריה (אותה קטגוריה יכולה להגיע משתי מחלקות, למשל בגט). */
function itemsByCategory(customer: PickingCustomer): PickingCustomerItem[] {
  const categories = new Map<string, PickingCustomerItem[]>();
  for (const item of customer.items) {
    categories.set(item.categoryName, [...(categories.get(item.categoryName) ?? []), item]);
  }
  return [...categories.values()].flat();
}

/** תווים בשורת הערה (13pt מודגש, בתוך מסגרת, בטור של ~88 מ״מ) — הערכה זהירה, כולל "הערה:". */
const NOTE_CHARS_PER_LINE = 26;
/** המסגרת העבה והמרווחים סביב ההערה, בשורות. */
const NOTE_FRAME_ROWS = 0.8;

/** גובה ההערה בקוביית לקוח (החלטה 36): מסגרת, ושורה לכל ~26 תווים — הערה ארוכה נשברת לכמה שורות. */
function noteRows(note: string | null): number {
  if (!note) return 0;
  return NOTE_FRAME_ROWS + Math.ceil((note.length + 8) / NOTE_CHARS_PER_LINE);
}

/** גובה משוער של קוביית לקוח: כותרת, הערה, פס לכל קטגוריה ושורה לכל מוצר. */
export function customerBlockRows(customer: PickingCustomer): number {
  const categories = new Set(customer.items.map((i) => i.categoryName)).size;
  return HEADER_ROWS + categories + customer.items.length + noteRows(customer.note);
}

/** חלק מקוביית לקוח בטור: כל הלקוח, או המשך שלו מהטור הקודם (`continued`). */
export type ColumnPiece = Piece<PickingCustomer, PickingCustomerItem>;

/** קוביית לקוח: כותרת (והערה בחלק הראשון), ושורה לכל מוצר — ועוד שורה לפס הקטגוריה כשהיא
 *  מתחלפת או בתחילת חלק. */
const customerRows: BlockRows<PickingCustomer, PickingCustomerItem> = {
  items: itemsByCategory,
  headRows: (customer, continued) => HEADER_ROWS + (continued ? 0 : noteRows(customer.note)),
  itemRows: (item, prev) => (prev?.categoryName === item.categoryName ? 1 : 2),
};

/** סידור הלקוחות בטורי הדף (ראו layoutPieces). */
export function layoutColumns(customers: PickingCustomer[], grid: CubeGrid): ColumnPiece[][] {
  return layoutPieces(customers, customerRows, grid.columnRows);
}

/** חלק מקוביית מוצר בהדפסה לפי מוצר (החלטה 40). */
export type ProductPiece = Piece<PickingProduct, PickingLine>;

/** קוביית מוצר: כותרת המוצר, ושורה לכל לקוח — ומתחתיה הערת ההזמנה של הלקוח, אם יש. */
const productRows: BlockRows<PickingProduct, PickingLine> = {
  items: (product) => product.lines,
  headRows: () => HEADER_ROWS,
  itemRows: (line) => 1 + noteRows(line.note),
};

/** סידור קוביות המוצרים בטורי הדף, בסדר שהתקבל (מחלקה ואז קטלוג). */
export function layoutProductColumns(products: PickingProduct[], grid: CubeGrid): ProductPiece[][] {
  return layoutPieces(products, productRows, grid.columnRows);
}

export interface CustomerGroup {
  label: string;
  customers: PickingCustomer[];
}

type Profile = Map<string, number>;

function profileOf(customer: PickingCustomer): Profile {
  const profile: Profile = new Map();
  for (const item of customer.items)
    profile.set(item.categoryName, (profile.get(item.categoryName) ?? 0) + 1);
  return profile;
}

function cosine(a: Profile, b: Profile): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of a) {
    dot += v * (b.get(k) ?? 0);
    na += v * v;
  }
  for (const v of b.values()) nb += v * v;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** לקוחות בסדר שלהם, מחולקים לדפים רצופים שכל אחד נכנס בטורי הדף (דף העוגות — בלי קיבוץ). */
export function paginateCustomers(customers: PickingCustomer[], grid: CubeGrid): PickingCustomer[][] {
  const pages: PickingCustomer[][] = [];
  let page: PickingCustomer[] = [];
  for (const customer of customers) {
    const next = [...page, customer];
    if (page.length && layoutColumns(next, grid).length > grid.columns) {
      pages.push(page);
      page = [customer];
    } else {
      page = next;
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

interface Cluster {
  members: number[];
  rows: number;
}

/**
 * `customers` — בסדר הקבוע של הדף (לפי קוד). `categoryOrder` — שמות הקטגוריות בסדר הקטלוג:
 * הדפים יוצאים לפי הקטגוריה הדומיננטית של כל קבוצה, כדי שסדר הדפים יהיה יציב מיום ליום.
 */
export function groupSimilarCustomers(
  customers: PickingCustomer[],
  categoryOrder: string[],
  grid: CubeGrid,
): CustomerGroup[] {
  const profiles = customers.map(profileOf);
  const rows = customers.map(customerBlockRows);
  const rowsOf = (i: number) => rows[i] ?? 0;
  const pageRows = grid.columns * grid.columnRows;
  /** הלקוחות (אינדקסים, בסדר הדף) נכנסים בדף אחד; לקוח בודד תמיד "נכנס" — הדפדפן ימשיך אותו. */
  const fits = (members: number[]) =>
    members.length < 2 ||
    layoutColumns(
      [...members].sort((m, n) => m - n).flatMap((i) => customers[i] ?? []),
      grid,
    ).length <= grid.columns;
  // פרופיל של קבוצה = סכום הפרופילים המנורמלים של הלקוחות בה (כל לקוח במשקל שווה); הדמיון בין
  // שתי קבוצות = cosine בין הפרופילים שלהן. לקוח "דליל" (רק בגט) נמשך לקבוצה שבגט בולט בה,
  // גם אם אין לו מוצר משותף עם כל לקוח בה בנפרד.
  const unit = profiles.map((profile) => {
    const norm = Math.sqrt([...profile.values()].reduce((s, v) => s + v * v, 0)) || 1;
    return new Map([...profile].map(([k, v]) => [k, v / norm]));
  });
  const linkage = (x: Cluster, y: Cluster) => {
    const sum = (c: Cluster) => {
      const total: Profile = new Map();
      for (const i of c.members)
        for (const [k, v] of unit[i] ?? []) total.set(k, (total.get(k) ?? 0) + v);
      return total;
    };
    return cosine(sum(x), sum(y));
  };
  const merge = (clusters: Cluster[], a: number, b: number) => {
    const x = clusters[a];
    const y = clusters[b];
    if (!x || !y) return;
    clusters[a] = {
      members: [...x.members, ...y.members].sort((m, n) => m - n),
      rows: x.rows + y.rows,
    };
    clusters.splice(b, 1);
  };

  /** איחוד הזוג הדומה ביותר, עד שנשארות `target` קבוצות או שאין זוג בדמיון `minSimilarity`. */
  const agglomerate = (clusters: Cluster[], target: number, minSimilarity: number) => {
    while (clusters.length > target) {
      let best: { a: number; b: number; s: number } | null = null;
      for (let a = 0; a < clusters.length; a++) {
        for (let b = a + 1; b < clusters.length; b++) {
          const x = clusters[a];
          const y = clusters[b];
          if (!x || !y) continue;
          const s = linkage(x, y);
          if (s >= minSimilarity && (!best || s > best.s)) best = { a, b, s };
        }
      }
      if (!best) break;
      merge(clusters, best.a, best.b);
    }
    return clusters;
  };
  const singles = (members: number[]): Cluster[] =>
    members.map((i) => ({ members: [i], rows: rowsOf(i) }));

  // שלב 1: סוגי לקוחות — בלי מגבלת דף.
  const types = agglomerate(singles(customers.map((_, i) => i)), 1, MIN_SIMILARITY);

  // שלב 2: סוג גדול מדף מתחלק ל-k דפים (k המינימלי שאפשר): מחלקים אותו ל-k תתי-קבוצות דומות,
  // ומדף שחורג מעבירים כל פעם את הלקוח שהכי מתאים לדף אחר שיש בו מקום (דף שנכנס נשאר כזה,
  // ולכן זה נגמר). לקוח שגדול מדף שלם נשאר לבד (הדפדפן ימשיך אותו לדף הבא). אם אי אפשר — k+1.
  const pages: Cluster[] = types.flatMap((type) => {
    if (fits(type.members)) return [type];
    for (let k = Math.ceil(type.rows / pageRows); ; k++) {
      const parts = agglomerate(singles(type.members), k, -1);
      for (;;) {
        let best: { from: number; to: number; m: number; s: number } | null = null;
        parts.forEach((from, f) => {
          if (fits(from.members)) return;
          for (const m of from.members) {
            parts.forEach((to, t) => {
              if (t === f || !fits([...to.members, m])) return;
              const s = linkage({ members: [m], rows: 0 }, to);
              if (!best || s > best.s) best = { from: f, to: t, m, s };
            });
          }
        });
        if (!best) break;
        const { from, to, m } = best;
        const source = parts[from];
        const target = parts[to];
        if (!source || !target) break;
        parts[from] = {
          members: source.members.filter((x) => x !== m),
          rows: source.rows - rowsOf(m),
        };
        parts[to] = {
          members: [...target.members, m].sort((x, y) => x - y),
          rows: target.rows + rowsOf(m),
        };
      }
      if (parts.every((part) => fits(part.members))) return parts;
    }
  });

  // שלב 3: דף קטן מצטרף לדף הדומה ביותר שיש בו מקום (גם בדמיון נמוך) — הקטן ביותר קודם.
  for (;;) {
    let best: { a: number; b: number; s: number } | null = null;
    const small = pages
      .map((page, i) => ({ page, i }))
      .filter(({ page }) => page.rows < pageRows * SMALL_SHARE)
      .sort((p, q) => p.page.rows - q.page.rows || p.i - q.i);
    for (const { page, i } of small) {
      for (let j = 0; j < pages.length; j++) {
        const other = pages[j];
        if (j === i || !other || !fits([...page.members, ...other.members])) continue;
        const s = linkage(page, other);
        if (!best || s > best.s) best = { a: Math.min(i, j), b: Math.max(i, j), s };
      }
      if (best) break;
    }
    if (!best) break;
    merge(pages, best.a, best.b);
  }

  return pages
    .map((page) => {
      const members = page.members.flatMap((i) => customers[i] ?? []);
      return { ...describeGroup(members, categoryOrder), customers: members, first: page.members[0] ?? 0 };
    })
    .sort((p, q) => p.dominant - q.dominant || p.first - q.first)
    .map(({ label, customers: members }) => ({ label, customers: members }));
}

/**
 * תווית לקבוצת לקוחות: הקטגוריה המובילה, ועוד עד שתיים שתופסות לפחות 15% מהמוצרים. `dominant` —
 * המקום של הקטגוריה המובילה בקטלוג, לסידור הקבוצות בסדר יציב מיום ליום.
 */
export function describeGroup(
  members: PickingCustomer[],
  categoryOrder: string[],
): { label: string; dominant: number } {
  const rank = (name: string) => {
    const i = categoryOrder.indexOf(name);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const counts = new Map<string, number>();
  for (const c of members) {
    for (const item of c.items) counts.set(item.categoryName, (counts.get(item.categoryName) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((s, n) => s + n, 0);
  const top = [...counts.entries()].sort((p, q) => q[1] - p[1] || rank(p[0]) - rank(q[0]));
  const shown = top
    .filter(([, n], i) => i === 0 || (i < 3 && n / total >= 0.15))
    .map(([name]) => name);
  return {
    label: shown.sort((p, q) => rank(p) - rank(q)).join(" · "),
    dominant: rank(top[0]?.[0] ?? ""),
  };
}
