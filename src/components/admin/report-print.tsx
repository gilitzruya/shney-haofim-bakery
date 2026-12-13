import type { ReactNode } from "react";
import { roundLabel, type RoundId } from "@/data/catalog";
import { sheetClasses, type PageSpec } from "@/lib/admin/print-page";
import { formatDate, formatWeekday } from "@/lib/format";

/**
 * רכיבים משותפים לגיליונות ההדפסה (PRD §4.10–4.11, החלטות 32, 40): הגיליון עצמו בגודל הדף
 * שנבחר, דף בגובה דף מודפס עם מקום להערות בתחתית, ותווית סבב בולטת לכותרת.
 */

/** גיליון דוח: מוצג רק בהדפסה, בגודל ובכיוון של `spec` (styles.css בוחר את @page לפי המחלקות). */
export function ReportSheet({ spec, children }: { spec: PageSpec; children: ReactNode }) {
  return (
    <div
      className={`report-sheet hidden print:block print:bg-white ${sheetClasses(spec)}`}
      dir="rtl"
      style={{ backgroundColor: "#fff" }}
    >
      {children}
    </div>
  );
}

/**
 * דף אחד בגיליון: התוכן למעלה, ומקום ריק "הערות" בתחתית הדף לכתיבה ביד. הגובה המינימלי
 * (`.report-page` ב-styles.css) הוא גובה הדף המודפס — כך שהתיבה נדחפת לתחתית; אם התוכן גולש
 * לדף נוסף, התיבה יוצאת בסוף התוכן.
 * `keepNotesWithContent` — בטבלה (דוח הייצור): לא להשאיר את התיבה לבד בדף, אלא להעביר איתה את
 * השורות האחרונות. לא בדפי הליקוט: שם התוכן מחולק לדפים מראש, והדפדפן היה מעביר את כולו לדף
 * הבא ומשאיר את הכותרת לבד.
 * `notes={false}` — בלי המקום להערות (דף העוגות ב"מוצר+לקוח", החלטה 42: המקום לטבלאות).
 */
export function ReportPage({
  children,
  keepNotesWithContent = false,
  notes = true,
}: {
  children: ReactNode;
  keepNotesWithContent?: boolean | undefined;
  notes?: boolean | undefined;
}) {
  return (
    <section className="report-page flex break-after-page flex-col text-black last:break-after-auto">
      {children}
      {notes ? <NotesBox keepWithContent={keepNotesWithContent} /> : null}
    </section>
  );
}

/**
 * מקום להערות: הכותרת "הערות:" ומקום ריק לשורה-שתיים בכתב יד — 15 מ״מ בסך הכול, בלי מסגרת
 * (בקשת גילי, 2026-12-13: היה תיבה ממוסגרת של ~28 מ״מ; המקום שהתפנה — לעוד שורה בדף).
 */
function NotesBox({ keepWithContent = false }: { keepWithContent?: boolean | undefined }) {
  return (
    <div
      className={`mt-auto h-[15mm] break-inside-avoid pt-1 ${keepWithContent ? "break-before-avoid" : ""}`}
    >
      <div className="text-[12pt] font-bold">הערות:</div>
    </div>
  );
}

/** "סבב ראשון" / "סבב שני" — תווית שחורה מלאה עם טקסט לבן, הדבר הראשון שרואים בכותרת. */
export function RoundBadge({ round }: { round: RoundId }) {
  return (
    <span
      className="inline-block rounded-[3px] px-3 py-0.5 text-[17pt] leading-tight font-extrabold whitespace-nowrap text-white"
      style={{ backgroundColor: "#000" }}
    >
      {roundLabel(round)}
    </span>
  );
}

/**
 * כותרת דף בדפי הליקוט: הסבב, מה בדף, התאריך והסינון (אם יש — שלא יחשבו שזה כל היום), ובצד
 * השני המונים, "דף X מתוך Y" ו-`extra`.
 */
export function PickingPageHeader({
  round,
  title,
  date,
  filterLabel,
  counts,
  index,
  count,
  extra,
}: {
  round: RoundId;
  title: string;
  date: string;
  filterLabel: string | null;
  counts: string;
  index: number;
  count: number;
  extra?: ReactNode | undefined;
}) {
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-3 border-b-2 border-black pb-1">
        <div className="flex min-w-0 items-center gap-3">
          <RoundBadge round={round} />
          <span className="truncate text-[15pt] font-bold">{title}</span>
          <span className="text-[12pt] font-bold whitespace-nowrap">
            {formatWeekday(date)}, {formatDate(date)}
          </span>
        </div>
        <div className="flex items-center gap-3.5 text-[11pt] whitespace-nowrap">
          <span>{counts}</span>
          <span className="font-bold">
            דף {index} מתוך {count}
          </span>
          {extra}
        </div>
      </div>
      {/* שורה משלה, עד 2 שורות — מה נבחר במלואו. הגובה שמור בחישוב הדף (filterLineMm). */}
      {filterLabel ? (
        <div className="mb-2 line-clamp-2 border-[1.5px] border-black px-1.5 text-[11pt] leading-[1.25] font-bold">
          סינון: {filterLabel}
        </div>
      ) : null}
    </>
  );
}

/** ☐ לסימון מה שהוכן. */
export function CheckBox() {
  return <span className="inline-block size-[12px] border-[1.5px] border-black align-[-1px]" />;
}
