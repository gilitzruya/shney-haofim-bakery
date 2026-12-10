import { AlertTriangle } from "lucide-react";

import { departmentLabel, type RoundId } from "@/data/catalog";
import {
  CheckBox,
  PickingPageHeader,
  ReportPage,
  ReportSheet,
} from "@/components/admin/report-print";
import { cubeGrid, layoutProductColumns, type ProductPiece } from "@/lib/admin/customer-groups";
import { columnPages, type PageSpec } from "@/lib/admin/print-page";
import { pickingQty, shortName, type PickingRound } from "@/lib/admin/reports";

interface ProductPage {
  key: string;
  round: RoundId;
  title: string;
  columns: ProductPiece[][];
  index: number;
  count: number;
}

/**
 * גיליון "דף ליקוט לפי מוצר" להדפסה (החלטה 40) — כמו התצוגה "לפי מוצר" במסך: קובייה לכל מוצר,
 * ובה הלקוחות שהזמינו אותו עם הכמויות, ☐ לסימון; בטורים, לרוחב. לכל סבב — המוצרים לפי מחלקה
 * וסדר הקטלוג, והעוגות והמאפים בדף נפרד (מחלקה אחרת מכינה אותם).
 */
export function ProductPickingSheet({
  date,
  rounds,
  spec,
  filterLabel = null,
}: {
  date: string;
  rounds: PickingRound[];
  spec: PageSpec;
  filterLabel?: string | null | undefined;
}) {
  const grid = cubeGrid(spec);
  const pages: ProductPage[] = rounds.flatMap((round): ProductPage[] => {
    const parts = [
      { key: "main", title: "דף ליקוט לפי מוצר", products: round.products.filter((p) => p.department !== "cakes") },
      {
        key: "cakes",
        title: `דף ליקוט לפי מוצר — ${departmentLabel("cakes")}`,
        products: round.products.filter((p) => p.department === "cakes"),
      },
    ];
    const printed = parts.flatMap((part) =>
      columnPages(layoutProductColumns(part.products, grid), grid.columns).map((columns, i) => ({
        key: `${round.round}-${part.key}-${i}`,
        title: part.title,
        columns,
      })),
    );
    return printed.map((page, i) => ({ ...page, round: round.round, index: i + 1, count: printed.length }));
  });

  const cell = "overflow-hidden px-1 text-[14pt] leading-[1.25] text-ellipsis whitespace-nowrap";
  return (
    <ReportSheet spec={spec}>
      {pages.map((page) => {
        const pieces = page.columns.flat();
        const productsCount = new Set(pieces.map((piece) => piece.block.productId)).size;
        const linesCount = pieces.reduce((sum, piece) => sum + piece.items.length, 0);
        return (
          <ReportPage key={page.key}>
            <PickingPageHeader
              round={page.round}
              title={page.title}
              date={date}
              filterLabel={filterLabel}
              counts={`${productsCount} מוצרים · ${linesCount} שורות`}
              index={page.index}
              count={page.count}
              extra={
                <span className="flex items-center gap-1">
                  <CheckBox /> = הוכן
                </span>
              }
            />
            <div
              className="grid items-start gap-4"
              style={{ gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))` }}
            >
              {page.columns.map((column, c) => (
                <div
                  key={c}
                  className="min-w-0 self-stretch"
                  style={
                    c > 0
                      ? { borderInlineStart: "1px solid #ccc", paddingInlineStart: "8px" }
                      : undefined
                  }
                >
                  {column.map(({ block: product, items, continued }) => (
                    // אותו מבנה כמו קוביית הלקוח בדף "לפי לקוח": כותרת מודגשת ומסגרת עבה.
                    <div
                      key={`${product.productId}-${continued ? "more" : "start"}`}
                      className="mb-10 break-inside-avoid border-2 border-black last:mb-0"
                    >
                      <div
                        className="flex items-baseline justify-between gap-1 border-b-2 border-black px-1.5 py-0.5 text-[16pt] leading-[1.25] font-extrabold"
                        style={{ backgroundColor: "#d6d6d6" }}
                      >
                        <span className="overflow-hidden text-ellipsis whitespace-nowrap">
                          {product.productName}
                          {product.sku ? (
                            <span className="ms-1.5 text-[12pt] font-bold">({product.sku})</span>
                          ) : null}
                        </span>
                        <span className="text-[12pt] font-bold whitespace-nowrap">
                          {continued ? "המשך" : `סה״כ ${pickingQty(product.total, product.unit)}`}
                        </span>
                      </div>
                      <table className="w-full table-fixed border-collapse">
                        <tbody>
                          {items.map((line) => [
                            <tr
                              key={line.key}
                              className="border-t border-[#e2e2e2] first:border-t-0"
                            >
                              <td className={`${cell} w-[20px] pe-0`}>
                                <CheckBox />
                              </td>
                              <td className={cell}>
                                {/* שם הלקוח מודגש; הקוד רגיל וקטן יותר. */}
                                <span className="me-1 text-[10pt]">{line.customerCode ?? ""}</span>
                                <span className="font-bold">
                                  {line.branchName ? `${line.branchName} · ` : ""}
                                  {shortName(line.customerName)}
                                </span>
                              </td>
                              <td className={`${cell} w-[78px] text-center font-bold`}>
                                {pickingQty(line.qty, product.unit)}
                              </td>
                            </tr>,
                            // הערת ההזמנה מתחת ללקוח — אותה מסגרת עבה כמו בדף "לפי לקוח" (החלטה 36).
                            line.note ? (
                              <tr key={`${line.key}-note`}>
                                <td colSpan={3} className="px-1.5 pb-1">
                                  <div className="border-[3px] border-black px-1.5 py-0.5 text-[13pt] leading-[1.2] font-bold">
                                    <AlertTriangle className="me-1 inline-block size-[13pt] align-[-2pt]" />
                                    הערה: {line.note}
                                  </div>
                                </td>
                              </tr>
                            ) : null,
                          ])}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </ReportPage>
        );
      })}
    </ReportSheet>
  );
}
