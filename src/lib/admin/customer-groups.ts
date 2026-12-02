import type { PickingCustomer } from "@/lib/admin/reports";

/**
 * קיבוץ לקוחות דומים לדפי ליקוט (PRD §4.11, החלטה 32): כל קבוצה מודפסת בדף משלה, כמו הדפים
 * הידניים של המאפייה (מלונות / בגטים ולחמניות / פרנות). הקיבוץ דינמי — לפי מה שהוזמן היום:
 *  1. "סוגי לקוחות": פרופיל לכל לקוח = כמה מוצרים הזמין מכל קטגוריה; דמיון = cosine בין
 *     הפרופילים; איחוד הקבוצות הדומות ביותר כל עוד הדמיון מעל הסף.
 *  2. סוג שלא נכנס בדף אחד מתחלק למספר הדפים המינימלי, לתתי-קבוצות דומות. "נכנס בדף" = נכנס
 *     ב-3 טורים כשהדפדפן ממלא טור אחרי טור בסדר הלקוחות ולא שובר קובייה (columnsNeeded).
 *  3. דף קטן (פחות מחצי דף) מצטרף לדף הדומה ביותר שיש בו מקום — בלי דפים ריקים.
 * דטרמיניסטי: אותן הזמנות → אותה חלוקה. שוויון נשבר לפי סדר הלקוחות שהתקבל (לפי קוד).
 */

/** גובה משוער של קוביית לקוח, ביחידות של שורת מוצר בדף (14pt). */
export function customerBlockRows(customer: PickingCustomer): number {
  const categories = new Set(customer.items.map((i) => i.categoryName)).size;
  // כותרת הלקוח (16pt) + רווח עד הלקוח הבא ≈ 3.5 שורות; פס קטגוריה ≈ שורה; הערה ≈ שורה.
  return 3.5 + categories + customer.items.length + (customer.note ? 1 : 0);
}

/** גובה טור בדף ליקוט לרוחב, אחרי כותרת הדף ותיבת ההערות, בשורות — עם מרווח ביטחון. */
const COLUMN_ROWS = 24;
const COLUMNS = 3;
const MIN_SIMILARITY = 0.4;
const SMALL_SHARE = 0.5;

/**
 * קוביית לקוח שנכנסת בטור נשמרת שלמה (`break-inside-avoid`). קובייה גבוהה מטור (מלון עם 20+
 * מוצרים) נמשכת לטור הבא — אחרת הדפדפן משאיר אותה שלמה לכל גובה הדף ודוחף את ההערות לדף נוסף.
 */
export function keepBlockWhole(customer: PickingCustomer): boolean {
  return customerBlockRows(customer) <= COLUMN_ROWS;
}

/**
 * כמה טורים תופסות קוביות בגבהים האלה, בסדר הזה: הדפדפן ממלא טור אחרי טור; קובייה שלמה שלא
 * נכנסת בטור עוברת לטור הבא, וקובייה גבוהה מטור ממשיכה מהמקום הפנוי לטורים הבאים.
 */
export function columnsNeeded(blockRows: number[]): number {
  let columns = 0;
  let used = COLUMN_ROWS;
  for (const rows of blockRows) {
    if (rows > COLUMN_ROWS) {
      if (columns === 0) {
        columns = 1;
        used = 0;
      }
      used += rows;
      while (used > COLUMN_ROWS) {
        columns += 1;
        used -= COLUMN_ROWS;
      }
    } else if (used + rows <= COLUMN_ROWS) {
      used += rows;
    } else {
      columns += 1;
      used = rows;
    }
  }
  return columns;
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

/** לקוחות בסדר שלהם, מחולקים לדפים רצופים שכל אחד נכנס ב-3 טורים (דף העוגות — בלי קיבוץ). */
export function paginateCustomers(customers: PickingCustomer[]): PickingCustomer[][] {
  const pages: PickingCustomer[][] = [];
  let page: PickingCustomer[] = [];
  for (const customer of customers) {
    const next = [...page, customer];
    if (page.length && columnsNeeded(next.map(customerBlockRows)) > COLUMNS) {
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
): CustomerGroup[] {
  const profiles = customers.map(profileOf);
  const rows = customers.map(customerBlockRows);
  const rowsOf = (i: number) => rows[i] ?? 0;
  const pageRows = COLUMNS * COLUMN_ROWS;
  /** הלקוחות (אינדקסים, בסדר הדף) נכנסים בדף אחד; לקוח בודד תמיד "נכנס" — הדפדפן ימשיך אותו. */
  const fits = (members: number[]) =>
    members.length < 2 || columnsNeeded([...members].sort((m, n) => m - n).map(rowsOf)) <= COLUMNS;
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

  const rank = (name: string) => {
    const i = categoryOrder.indexOf(name);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return pages
    .map((page) => {
      const members = page.members.flatMap((i) => customers[i] ?? []);
      const counts = new Map<string, number>();
      for (const c of members) {
        for (const item of c.items)
          counts.set(item.categoryName, (counts.get(item.categoryName) ?? 0) + 1);
      }
      const total = [...counts.values()].reduce((s, n) => s + n, 0);
      const top = [...counts.entries()].sort((p, q) => q[1] - p[1] || rank(p[0]) - rank(q[0]));
      // תווית: הקטגוריה המובילה, ועוד עד שתיים שתופסות לפחות 15% מהמוצרים בדף.
      const shown = top
        .filter(([, n], i) => i === 0 || (i < 3 && n / total >= 0.15))
        .map(([name]) => name);
      return {
        label: shown.sort((p, q) => rank(p) - rank(q)).join(" · "),
        customers: members,
        dominant: rank(top[0]?.[0] ?? ""),
        first: page.members[0] ?? 0,
      };
    })
    .sort((p, q) => p.dominant - q.dominant || p.first - q.first)
    .map(({ label, customers: members }) => ({ label, customers: members }));
}
