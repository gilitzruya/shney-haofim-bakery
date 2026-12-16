import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { roundLabel, type RoundId } from "@/data/catalog";
import { sheetClasses, type PageSpec } from "@/lib/admin/print-page";
import { isCutoffPassed, serverNowMs } from "@/lib/cutoff";
import { formatDate, formatIsraelDayTime, formatWeekday } from "@/lib/format";

/**
 * רכיבים משותפים לגיליונות ההדפסה (PRD §4.10–4.11, החלטות 32, 40): הגיליון עצמו בגודל הדף
 * שנבחר, דף בגובה דף מודפס עם מקום להערות בתחתית, ותווית סבב בולטת לכותרת.
 */

/** רגע ההדפסה (ISO, שעון השרת) לכל הדפים בגיליון. null — לפני הטעינה בדפדפן. */
const PrintedAtContext = createContext<string | null>(null);

/** הרגע שבו נפתחה ההדפסה, ולא שבו נטען המסך — דוח יכול להישאר פתוח שעות. */
function usePrintedAt(): string | null {
  const [printedAt, setPrintedAt] = useState<string | null>(null);
  useEffect(() => {
    const stamp = () => setPrintedAt(new Date(serverNowMs()).toISOString());
    // flushSync: הדפדפן מצלם את הדף מיד אחרי האירוע, לפני רינדור רגיל.
    const onBeforePrint = () => flushSync(stamp);
    stamp();
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, []);
  return printedAt;
}

/**
 * "הודפס: 16.12 · 18:05" בכותרת כל דף (החלטה 50), ולפני שעת הסגירה — גם שהדף עוד לא סופי.
 * שורה נמוכה שנכנסת בגובה הקיים של הכותרת, כך שהחלוקה לדפים לא משתנה.
 */
export function PrintStamp({ date }: { date: string }) {
  const printedAt = useContext(PrintedAtContext);
  if (!printedAt) return null;
  return (
    <div className="text-[9pt] leading-none whitespace-nowrap">
      הודפס: {formatIsraelDayTime(printedAt)}
      {isCutoffPassed(date) ? null : (
        <span className="font-bold"> · לפני שעת הסגירה, ייתכנו שינויים</span>
      )}
    </div>
  );
}

/** גיליון דוח: מוצג רק בהדפסה, בגודל ובכיוון של `spec` (styles.css בוחר את @page לפי המחלקות). */
export function ReportSheet({ spec, children }: { spec: PageSpec; children: ReactNode }) {
  const printedAt = usePrintedAt();
  return (
    <div
      className={`report-sheet hidden print:block print:bg-white ${sheetClasses(spec)}`}
      dir="rtl"
      style={{ backgroundColor: "#fff" }}
    >
      <PrintedAtContext.Provider value={printedAt}>{children}</PrintedAtContext.Provider>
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
 * השני המונים, "דף X מתוך Y", `extra` ושעת ההדפסה.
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
        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-center gap-3.5 text-[11pt] leading-[1.2] whitespace-nowrap">
            <span>{counts}</span>
            <span className="font-bold">
              דף {index} מתוך {count}
            </span>
            {extra}
          </div>
          <PrintStamp date={date} />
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
