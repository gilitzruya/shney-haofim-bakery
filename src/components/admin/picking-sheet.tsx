import { AlertTriangle } from "lucide-react";

import { catalogCategories, departmentLabel, type RoundId } from "@/data/catalog";
import { ReportPage, RoundBadge } from "@/components/admin/report-print";
import {
  columnPages,
  groupSimilarCustomers,
  layoutColumns,
  paginateCustomers,
  type ColumnPiece,
} from "@/lib/admin/customer-groups";
import {
  pickingByCustomer,
  pickingQty,
  type PickingCustomerItem,
  type PickingRound,
} from "@/lib/admin/reports";
import { formatDate, formatWeekday } from "@/lib/format";

/** שם לקוח קצר לדף צפוף — בלי סיומת "בע״מ", שלא עוזרת לזהות את הארגז. */
function shortName(name: string): string {
  return name
    .replace(/\s*בע["״]?מ\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface PickingPage {
  key: string;
  round: RoundId;
  /** מה בדף: הקטגוריות הבולטות של קבוצת הלקוחות, או "עוגות ומאפים". */
  title: string;
  /** עד 3 טורים, כל אחד רשימת קוביות לקוח (או המשך של לקוח מהטור הקודם). */
  columns: ColumnPiece[][];
  /** מספר הדף בתוך הסבב, ומתוך כמה. */
  index: number;
  count: number;
}

/**
 * גיליון "דף ליקוט להעמסה" להדפסה (PRD §4.11, החלטה 32) — לרוחב, 3 טורים של קוביות לקוח: בכל
 * קובייה הלקוח, הקטגוריות שהזמין והמוצרים עם הכמויות; ☐ לסימון מה שהוכן. לכל סבב:
 *  - דף לכל קבוצת לקוחות דומים (groupSimilarCustomers) — כמו הדפים הידניים של המאפייה
 *    (מלונות / בגטים ולחמניות / פרנות), אבל מחושב מההזמנות של היום.
 *  - דף "עוגות ומאפים" — מחלקת העוגות מכינה ארגז לכל לקוח בנפרד (כמה דפים אם לא נכנס באחד).
 * בכל דף הסבב בולט בכותרת, ותיבת הערות ריקה בתחתית.
 * הכיוון לרוחב מוגדר ב-styles.css (`@page picking`) — רק לגיליון הזה, שאר ההדפסות נשארות לאורך.
 */
export function PickingSheet({ date, rounds }: { date: string; rounds: PickingRound[] }) {
  const categoryOrder = catalogCategories().map((c) => c.name);
  const pages: PickingPage[] = rounds.flatMap((round): PickingPage[] => {
    const main = pickingByCustomer(round.products.filter((p) => p.department !== "cakes"));
    const cakes = pickingByCustomer(round.products.filter((p) => p.department === "cakes"));
    const parts = [
      ...groupSimilarCustomers(main, categoryOrder).map((group, i) => ({
        key: `${round.round}-${i}`,
        title: group.label,
        customers: group.customers,
      })),
      ...paginateCustomers(cakes).map((customers, i) => ({
        key: `${round.round}-cakes-${i}`,
        title: departmentLabel("cakes"),
        customers,
      })),
    ];
    // דף מודפס לכל 3 טורים — בדרך כלל דף אחד לקבוצה.
    const printed = parts.flatMap((part) =>
      columnPages(layoutColumns(part.customers)).map((columns, i) => ({
        key: `${part.key}-${i}`,
        title: part.title,
        columns,
      })),
    );
    return printed.map((page, i) => ({
      ...page,
      round: round.round,
      index: i + 1,
      count: printed.length,
    }));
  });

  return (
    <div
      className="picking-sheet hidden print:block print:bg-white"
      dir="rtl"
      style={{ backgroundColor: "#fff" }}
    >
      {pages.map((page) => {
        const pieces = page.columns.flat();
        const customersCount = new Set(pieces.map((piece) => piece.customer.key)).size;
        const linesCount = pieces.reduce((sum, piece) => sum + piece.items.length, 0);
        return (
          <ReportPage key={page.key}>
            <div className="mb-2 flex items-center justify-between gap-3 border-b-2 border-black pb-1">
              <div className="flex min-w-0 items-center gap-3">
                <RoundBadge round={page.round} />
                <span className="truncate text-[15pt] font-bold">
                  דף ליקוט להעמסה — {page.title}
                </span>
                <span className="text-[12pt] font-bold whitespace-nowrap">
                  {formatWeekday(date)}, {formatDate(date)}
                </span>
              </div>
              <div className="flex items-center gap-3.5 text-[11pt] whitespace-nowrap">
                <span>
                  {customersCount} לקוחות · {linesCount} שורות
                </span>
                <span className="font-bold">
                  דף {page.index} מתוך {page.count}
                </span>
                <span className="flex items-center gap-1">
                  <CheckBox /> = הוכן
                </span>
              </div>
            </div>

            <CustomerColumns columns={page.columns} />
          </ReportPage>
        );
      })}
    </div>
  );
}

/**
 * קוביות הלקוחות של דף, בטורים שכבר סודרו (layoutColumns — לא טורי CSS, שהדפדפן מאזן). קובייה
 * לכל לקוח (לפי קוד): בראשה הלקוח והערת ההזמנה, ומתחתיה כל קטגוריה שהזמין ממנה עם המוצרים
 * והכמויות שלו. לקוח שממשיך מהטור הקודם — שוב הכותרת, עם "המשך".
 */
function CustomerColumns({ columns }: { columns: ColumnPiece[][] }) {
  const cell = "overflow-hidden px-1 text-[14pt] leading-[1.25] text-ellipsis whitespace-nowrap";
  return (
    <div className="grid grid-cols-3 items-start gap-4">
      {columns.map((column, c) => (
        <div
          key={c}
          className="min-w-0 self-stretch"
          style={
            c > 0 ? { borderInlineStart: "1px solid #ccc", paddingInlineStart: "8px" } : undefined
          }
        >
          {column.map(({ customer, items, continued }) => {
            const categories = new Map<string, PickingCustomerItem[]>();
            for (const item of items) {
              categories.set(item.categoryName, [
                ...(categories.get(item.categoryName) ?? []),
                item,
              ]);
            }
            return (
              // רווח גדול ומסגרת עבה בין לקוח ללקוח, וכותרת לקוח גדולה ומודגשת — כדי שיהיה ברור
              // איפה נגמרת הזמנה אחת ומתחילה הבאה (הפסים הכהים בתוך הקובייה הם קטגוריות).
              <div
                key={`${customer.key}-${continued ? "more" : "start"}`}
                className="mb-10 break-inside-avoid border-2 border-black last:mb-0"
              >
                <div
                  className="flex items-baseline justify-between gap-1 border-b-2 border-black px-1.5 py-0.5 text-[16pt] leading-[1.25] font-extrabold"
                  style={{ backgroundColor: "#d6d6d6" }}
                >
                  <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                    <span className="me-2 text-[13pt] font-bold">
                      {customer.customerCode ?? ""}
                    </span>
                    {customer.branchName ? `${customer.branchName} · ` : ""}
                    {shortName(customer.customerName)}
                  </span>
                  <span className="text-[10pt] font-normal whitespace-nowrap">
                    {continued ? "המשך" : `${customer.items.length} מוצרים`}
                  </span>
                </div>
                {/* הערת ההזמנה: מסגרת עבה וכתב שחור מודגש — בולטת בכל מדפסת, גם שחור-לבן (החלטה 36).
                    הגובה שלה נכלל בחישוב הטורים (noteRows). */}
                {customer.note && !continued ? (
                  <div className="mx-1.5 my-1 border-[3px] border-black px-1.5 py-0.5 text-[13pt] leading-[1.2] font-bold">
                    <AlertTriangle className="me-1 inline-block size-[13pt] align-[-2pt]" />
                    הערה: {customer.note}
                  </div>
                ) : null}
                {[...categories].map(([name, categoryItems]) => (
                  <div key={name}>
                    <div
                      className="px-1.5 text-[12pt] leading-[1.3] font-bold text-white"
                      style={{ backgroundColor: "#444" }}
                    >
                      {name}
                    </div>
                    <table className="w-full table-fixed border-collapse">
                      <tbody>
                        {categoryItems.map((item) => (
                          <tr
                            key={item.productId}
                            className="border-t border-[#e2e2e2] first:border-t-0"
                          >
                            <td className={`${cell} w-[20px] pe-0`}>
                              <CheckBox />
                            </td>
                            <td className={cell}>
                              {item.productName}
                              {item.sku ? (
                                <span className="ms-1 text-[11pt]" style={{ color: "#555" }}>
                                  ({item.sku})
                                </span>
                              ) : null}
                            </td>
                            <td className={`${cell} w-[78px] text-center font-bold`}>
                              {pickingQty(item.qty, item.unit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CheckBox() {
  return <span className="inline-block size-[12px] border-[1.5px] border-black align-[-1px]" />;
}
