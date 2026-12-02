import { catalogCategories, departmentLabel, type RoundId } from "@/data/catalog";
import { ReportPage, RoundBadge } from "@/components/admin/report-print";
import {
  groupSimilarCustomers,
  keepBlockWhole,
  paginateCustomers,
} from "@/lib/admin/customer-groups";
import {
  pickingByCustomer,
  pickingQty,
  type PickingCustomer,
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
  customers: PickingCustomer[];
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
    return parts.map((part, i) => ({
      ...part,
      round: round.round,
      index: i + 1,
      count: parts.length,
    }));
  });

  return (
    <div
      className="picking-sheet hidden print:block print:bg-white"
      dir="rtl"
      style={{ backgroundColor: "#fff" }}
    >
      {pages.map((page) => {
        const linesCount = page.customers.reduce((sum, c) => sum + c.items.length, 0);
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
                  {page.customers.length} לקוחות · {linesCount} שורות
                </span>
                <span className="font-bold">
                  דף {page.index} מתוך {page.count}
                </span>
                <span className="flex items-center gap-1">
                  <CheckBox /> = הוכן
                </span>
              </div>
            </div>

            <CustomerBlocks customers={page.customers} />
          </ReportPage>
        );
      })}
    </div>
  );
}

/**
 * קוביות הלקוחות של דף: קובייה לכל לקוח (לפי קוד) — בראשה הלקוח והערת ההזמנה, ומתחתיה כל
 * קטגוריה שהזמין ממנה עם המוצרים והכמויות שלו. כך כל ארגז מרוכז במקום אחד.
 */
function CustomerBlocks({ customers }: { customers: PickingCustomer[] }) {
  const cell = "overflow-hidden px-1 text-[14pt] leading-[1.25] text-ellipsis whitespace-nowrap";
  return (
    <div className="columns-3 gap-4" style={{ columnRule: "1px solid #ccc" }}>
      {customers.map((customer) => {
        // לפי שם הקטגוריה ולא לפי רצף: אותה קטגוריה יכולה להגיע משתי מחלקות (למשל בגט).
        const categories = new Map<string, PickingCustomerItem[]>();
        for (const item of customer.items) {
          categories.set(item.categoryName, [...(categories.get(item.categoryName) ?? []), item]);
        }
        return (
          // רווח גדול ומסגרת עבה בין לקוח ללקוח, וכותרת לקוח גדולה ומודגשת — כדי שיהיה ברור איפה
          // נגמרת הזמנה אחת ומתחילה הבאה (הפסים הכהים בתוך הקובייה הם קטגוריות, לא לקוחות).
          // קובייה גבוהה מטור נמשכת לטור הבא (keepBlockWhole); המסגרת נסגרת ונפתחת בכל טור.
          <div
            key={customer.key}
            className={`mb-10 border-2 border-black ${keepBlockWhole(customer) ? "break-inside-avoid" : ""}`}
            style={{ boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}
          >
            <div
              className="flex break-after-avoid items-baseline justify-between gap-1 border-b-2 border-black px-1.5 py-0.5 text-[16pt] leading-[1.25] font-extrabold"
              style={{ backgroundColor: "#d6d6d6" }}
            >
              <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                <span className="me-2 text-[13pt] font-bold">{customer.customerCode ?? ""}</span>
                {customer.branchName ? `${customer.branchName} · ` : ""}
                {shortName(customer.customerName)}
              </span>
              <span className="text-[10pt] font-normal whitespace-nowrap">
                {customer.items.length} מוצרים
              </span>
            </div>
            {customer.note ? (
              <div className="px-1 text-[12pt] leading-[1.2]" style={{ color: "#7a5200" }}>
                הערה: {customer.note}
              </div>
            ) : null}
            {[...categories].map(([name, items]) => (
              <div key={name}>
                <div
                  className="break-after-avoid px-1.5 text-[12pt] leading-[1.3] font-bold text-white"
                  style={{ backgroundColor: "#444" }}
                >
                  {name}
                </div>
                <table className="w-full table-fixed border-collapse">
                  <tbody>
                    {items.map((item) => (
                      <tr
                        key={item.productId}
                        className="break-inside-avoid border-t border-[#e2e2e2] first:border-t-0"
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
  );
}

function CheckBox() {
  return <span className="inline-block size-[12px] border-[1.5px] border-black align-[-1px]" />;
}
