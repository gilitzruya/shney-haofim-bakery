/**
 * גודל הדף בהדפסת הדוחות (החלטה 40): A3 — ברירת המחדל, המדפסת של המאפייה — או A4, לאורך או
 * לרוחב. כל החישובים של "כמה נכנס בדף" (טורי קוביות, עמודות ושורות בטבלה) יוצאים מכאן.
 * styles.css מגדיר את אותם גדלים ל-@page ול-`--report-page-height` — לשנות את שניהם יחד.
 */
export type PaperSize = "A3" | "A4";

export const PAPER_CHIPS: Array<{ id: PaperSize; label: string }> = [
  { id: "A3", label: "דף A3" },
  { id: "A4", label: "דף A4" },
];

export const DEFAULT_PAPER: PaperSize = "A3";

export interface PageSpec {
  paper: PaperSize;
  landscape: boolean;
  /** הדוח מסונן — בכל דף שורת "סינון: …" (הטקסט הזה) מתחת לכותרת, והיא נלקחת מגובה התוכן. */
  filter?: string | undefined;
}

/**
 * גובה שורת הסינון בדף מודפס: שורה אחת של 11pt (~4.9 מ״מ), מסגרת והרווח עד התוכן — נמדד ~7.3;
 * טקסט ארוך נשבר לשורה שנייה (עד 2). כמה שורות — לפי האורך, ב-~2.4 מ״מ לתו (הערכה זהירה).
 */
export function filterLineMm(spec: PageSpec): number {
  if (!spec.filter) return 0;
  const lineMm = contentWidthMm(spec) - 4;
  return ("סינון: ".length + spec.filter.length) * 2.4 > lineMm ? 13 : 7.5;
}

const PAPER_MM: Record<PaperSize, { short: number; long: number }> = {
  A4: { short: 210, long: 297 },
  A3: { short: 297, long: 420 },
};

/** השוליים של @page: בפחות מ-10 מ״מ מדפסת חותכת את הטור השמאלי (2026-12-02). */
const PAGE_MARGIN_MM = 10;

function contentWidthMm(spec: PageSpec): number {
  const { short, long } = PAPER_MM[spec.paper];
  return (spec.landscape ? long : short) - 2 * PAGE_MARGIN_MM;
}

/** אזור התוכן בדף (בלי השוליים, ובלי שורת הסינון כשיש), במ״מ. */
export function contentBox(spec: PageSpec): { widthMm: number; heightMm: number } {
  const { short, long } = PAPER_MM[spec.paper];
  return {
    widthMm: contentWidthMm(spec),
    heightMm: (spec.landscape ? short : long) - 2 * PAGE_MARGIN_MM - filterLineMm(spec),
  };
}

/** המחלקות של גיליון ההדפסה — styles.css בוחר לפיהן את @page ואת גובה הדף. */
export function sheetClasses(spec: PageSpec): string {
  return `print-${spec.paper.toLowerCase()} ${spec.landscape ? "print-landscape" : "print-portrait"}`;
}

/** חלק מקובייה בטור: כל הקובייה, או המשך שלה מהטור הקודם (`continued`). */
export interface Piece<B, I> {
  block: B;
  items: I[];
  continued: boolean;
}

/** איך מודדים קובייה בשורות (שורת פריט בדף = יחידה אחת). */
export interface BlockRows<B, I> {
  items: (block: B) => I[];
  /** כותרת הקובייה; בחלק הראשון גם מה שמודפס רק בו (הערת ההזמנה). */
  headRows: (block: B, continued: boolean) => number;
  /** שורות של פריט; `prev` — הפריט שלפניו באותו חלק (undefined בתחילת חלק). */
  itemRows: (item: I, prev: I | undefined) => number;
}

/**
 * סידור קוביות בטורים — כאן ולא בדפדפן: בטורי CSS הדפדפן "מאזן" את הגבהים, וקובייה גדולה בדף
 * ריק יחסית נפרסת דק על כל הטורים (WORK_PLAN, 2026-12-02). טור מתמלא מלמעלה למטה בסדר הקוביות;
 * קובייה שלא נכנסת במקום שנשאר עוברת לטור הבא, וקובייה גבוהה מטור שלם ממשיכה בטור הבא תחת
 * כותרת "המשך".
 */
export function layoutPieces<B, I>(
  blocks: B[],
  rows: BlockRows<B, I>,
  columnRows: number,
): Piece<B, I>[][] {
  const columns: Piece<B, I>[][] = [];
  let column: Piece<B, I>[] = [];
  let used = 0;
  const nextColumn = () => {
    if (column.length) columns.push(column);
    column = [];
    used = 0;
  };
  for (const block of blocks) {
    const items = rows.items(block);
    const whole =
      rows.headRows(block, false) +
      items.reduce((sum, item, i) => sum + rows.itemRows(item, items[i - 1]), 0);
    if (whole <= columnRows) {
      if (used + whole > columnRows) nextColumn();
      column.push({ block, items, continued: false });
      used += whole;
      continue;
    }
    // קובייה גבוהה מטור: מתחילה במקום שנשאר אם יש בו לפחות כותרת ו-4 שורות.
    if (columnRows - used < rows.headRows(block, true) + 4) nextColumn();
    let piece: I[] = [];
    let pieceRows = rows.headRows(block, false);
    let continued = false;
    for (const item of items) {
      if (piece.length && used + pieceRows + rows.itemRows(item, piece.at(-1)) > columnRows) {
        column.push({ block, items: piece, continued });
        nextColumn();
        piece = [];
        pieceRows = rows.headRows(block, true);
        continued = true;
      }
      pieceRows += rows.itemRows(item, piece.at(-1));
      piece.push(item);
    }
    column.push({ block, items: piece, continued });
    used += pieceRows;
  }
  nextColumn();
  return columns;
}

/** הטורים בקבוצות של `perPage` — דף מודפס לכל קבוצה. */
export function columnPages<T>(columns: T[][], perPage: number): T[][][] {
  const pages: T[][][] = [];
  for (let i = 0; i < columns.length; i += perPage) pages.push(columns.slice(i, i + perPage));
  return pages;
}
