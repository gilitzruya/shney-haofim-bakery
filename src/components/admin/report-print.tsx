import type { ReactNode } from "react";
import { roundLabel, type RoundId } from "@/data/catalog";

/**
 * רכיבים משותפים לגיליונות ההדפסה (PRD §4.10–4.11, החלטה 32): דף בגובה דף מודפס עם תיבת הערות
 * בתחתית, ותווית סבב בולטת לכותרת.
 */

/**
 * דף אחד בגיליון: התוכן למעלה, ותיבת "הערות" ריקה בתחתית הדף לכתיבה ביד. הגובה המינימלי
 * (`.report-page` ב-styles.css) הוא גובה הדף המודפס — כך שהתיבה נדחפת לתחתית; אם התוכן גולש
 * לדף נוסף, התיבה יוצאת בסוף התוכן.
 * `keepNotesWithContent` — בטבלה (דוח הייצור): לא להשאיר את התיבה לבד בדף, אלא להעביר איתה את
 * השורות האחרונות. לא בדף הליקוט: שם הטורים הם בלוק אחד, והדפדפן היה מעביר את כולם לדף הבא
 * ומשאיר את הכותרת לבד.
 */
export function ReportPage({
  children,
  keepNotesWithContent = false,
}: {
  children: ReactNode;
  keepNotesWithContent?: boolean | undefined;
}) {
  return (
    <section className="report-page flex break-after-page flex-col text-black last:break-after-auto">
      {children}
      <NotesBox keepWithContent={keepNotesWithContent} />
    </section>
  );
}

/** תיבת הערות ריקה: מסגרת בלבד, בלי שורות (~25 מ״מ). */
export function NotesBox({ keepWithContent = false }: { keepWithContent?: boolean | undefined }) {
  return (
    <div
      className={`mt-auto break-inside-avoid pt-3 ${keepWithContent ? "break-before-avoid" : ""}`}
    >
      <div className="h-[25mm] border-[1.5px] border-black px-2 pt-1">
        <div className="text-[12pt] font-bold">הערות:</div>
      </div>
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
