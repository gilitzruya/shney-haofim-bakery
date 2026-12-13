import { AlertTriangle } from "lucide-react";

import { departmentLabel, roundLabel, type RoundId } from "@/data/catalog";
import { PickingPageHeader, ReportPage, ReportSheet } from "@/components/admin/report-print";
import { type PageSpec } from "@/lib/admin/print-page";
import {
  CAKES_MM,
  columnName,
  MATRIX_MM,
  matrixQty,
  noteText,
  paginateLarge,
  paginateMatrix,
  roundMatrix,
  type MatrixPiece,
  type MatrixRow,
  type MatrixTable,
} from "@/lib/admin/product-matrix";
import { shortName, type PickingRound } from "@/lib/admin/reports";

interface MatrixPage {
  key: string;
  round: RoundId;
  title: string;
  /** "מדפים" — בכל אחד טבלאות זו לצד זו (בדף העוגות; בשאר — טבלה במדף). */
  shelves: MatrixPiece[][];
  gapMm: number;
  /** המקום להערות בתחתית — לא בדף העוגות (החלטה 42). */
  notes: boolean;
  index: number;
  count: number;
}

/**
 * גיליון "מוצר+לקוח" להדפסה (החלטה 40) — לרוחב: טבלאות של לקוחות דומים (שורה ללקוח, עמודה
 * למוצר, סה״כ), ברצף אחת מתחת לשנייה. לכל סבב — המוצרים הרגילים, ואז העוגות והמאפים מדף חדש:
 * טבלה לכל קטגוריה ב-18pt, וטבלאות קטנות זו לצד זו (החלטה 42).
 * החלוקה לדפים מחושבת מראש (paginateMatrix / paginateLarge) לפי גבהים קבועים במ״מ, ותיבת
 * ההערות בתחתית כל דף — חוץ מדפי העוגות (המקום לטבלאות).
 */
export function MatrixPickingSheet({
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
  const pages: MatrixPage[] = rounds.flatMap((round): MatrixPage[] => {
    const { main, cakes } = roundMatrix(round, spec);
    const printed = [
      ...paginateMatrix(main, spec).map((pieces, i) => ({
        key: `${round.round}-main-${i}`,
        title: "דף ליקוט מוצר+לקוח",
        shelves: pieces.map((piece) => [piece]),
        gapMm: MATRIX_MM.gap,
        notes: true,
      })),
      ...paginateLarge(cakes, spec).map((shelves, i) => ({
        key: `${round.round}-cakes-${i}`,
        title: `דף ליקוט מוצר+לקוח — ${departmentLabel("cakes")}`,
        shelves,
        gapMm: CAKES_MM.gap,
        notes: false,
      })),
    ];
    return printed.map((page, i) => ({
      ...page,
      round: round.round,
      index: i + 1,
      count: printed.length,
    }));
  });

  return (
    <ReportSheet spec={spec}>
      {pages.map((page) => {
        const customers = new Set(
          page.shelves.flat().flatMap((p) => p.rows.map((r) => r.customer.key)),
        ).size;
        return (
          <ReportPage key={page.key} notes={page.notes}>
            <PickingPageHeader
              round={page.round}
              title={page.title}
              date={date}
              filterLabel={filterLabel}
              counts={`${customers} לקוחות`}
              index={page.index}
              count={page.count}
            />
            <div className="flex flex-col" style={{ gap: `${page.gapMm}mm` }}>
              {page.shelves.map((shelf) => (
                <div
                  key={`${shelf[0]?.table.key ?? ""}-${shelf[0]?.rows[0]?.customer.key ?? ""}`}
                  className="flex items-start"
                  style={{ gap: `${page.gapMm}mm` }}
                >
                  {shelf.map((piece) => (
                    <MatrixTableView
                      key={`${piece.table.key}-${piece.rows[0]?.customer.key ?? ""}`}
                      table={piece.table}
                      rows={piece.rows}
                      continued={piece.continued}
                      showTotals={piece.last}
                      variant="print"
                    />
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

/** התצוגה במסך: אותן טבלאות, לכל סבב, בגלילה לרוחב — מה שיודפס. */
export function MatrixScreenView({ round, spec }: { round: PickingRound; spec: PageSpec }) {
  const { main, cakes } = roundMatrix(round, spec);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[15px] font-bold text-heading">{roundLabel(round.round)}</h2>
        <span className="text-[11.5px] text-muted-foreground">
          {round.products.length} מוצרים · {round.customersCount} לקוחות
        </span>
      </div>
      {[...main, ...cakes].map((table) => (
        <div
          key={table.key}
          className="overflow-x-auto rounded-[16px] border border-border bg-card"
        >
          <MatrixTableView
            table={table}
            rows={table.rows}
            continued={false}
            showTotals
            variant="screen"
          />
        </div>
      ))}
    </section>
  );
}

/**
 * טבלה אחת (או חלק ממנה). בהדפסה — מסגרות שחורות, גדלים בנקודות (כמויות 14pt מודגש, לקוחות
 * 12pt, מוצרים 12pt ישרים — והעמודות האחרונות 14pt מסובבות, כמה שצריך כדי להיכנס לרוחב) וגובה
 * שורה קבוע במ״מ שהחלוקה לדפים מניחה. טבלה של דף העוגות (`large`) — הכול 18pt ושמות ישרים
 * (המק״ט וקוד הלקוח 12/14pt), במידות `CAKES_MM`. במסך — טוקני העיצוב, תמיד מסובב.
 */
function MatrixTableView({
  table,
  rows,
  continued,
  showTotals,
  variant,
}: {
  table: MatrixTable;
  rows: MatrixRow[];
  continued: boolean;
  showTotals: boolean;
  variant: "print" | "screen";
}) {
  const print = variant === "print";
  const large = print && table.large;
  // בהדפסה — העמודות הראשונות עם שם ישר, האחרונות מסובבות (במסך — תמיד מסובב).
  const flatAt = (i: number) => print && i < table.flatCount;
  const colMm = (i: number) =>
    large ? CAKES_MM.qtyCol : flatAt(i) ? MATRIX_MM.flatQtyCol : MATRIX_MM.qtyCol;
  const totalMm = large ? CAKES_MM.total : MATRIX_MM.total;
  const widthMm = print
    ? table.widthMm
    : MATRIX_MM.customerCol +
      table.columns.length * MATRIX_MM.qtyCol +
      (table.showMisc ? MATRIX_MM.miscCol : 0);
  const border = print ? "border border-black" : "border border-border";
  const mm = (n: number) => (print ? `${n}mm` : undefined);
  const span = table.columns.length + (table.showMisc ? 2 : 1);
  // לקוח עם הערה: השורה וההערה גוש אחד — בלי קו ביניהן, וקו עבה מתחת להערה.
  const joined = (row: MatrixRow) => (row.noteMm > 0 ? " border-b-0" : "");
  const title = [
    table.label,
    table.parts > 1 ? `חלק ${table.part} מתוך ${table.parts}` : null,
    continued ? "המשך" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <table
      className={`border-collapse ${print ? "text-black" : "text-foreground"}`}
      style={{ tableLayout: "fixed", width: `${widthMm}mm` }}
    >
      <colgroup>
        <col style={{ width: `${large ? CAKES_MM.customerCol : MATRIX_MM.customerCol}mm` }} />
        {table.columns.map((c, i) => (
          <col key={c.productId} style={{ width: `${colMm(i)}mm` }} />
        ))}
        {table.showMisc ? <col style={{ width: `${MATRIX_MM.miscCol}mm` }} /> : null}
      </colgroup>
      <thead>
        <tr style={{ height: `${print ? table.headMm : MATRIX_MM.head}mm` }}>
          <th
            className={`${border} px-1.5 py-1 text-start align-bottom ${large ? "text-[18pt] leading-[1.1]" : print ? "text-[12pt]" : "bg-card-muted text-[12px] text-heading"}`}
            style={print ? { backgroundColor: "#e6e6e6" } : undefined}
          >
            <div className="font-extrabold">{title}</div>
            <div
              className={
                large
                  ? "text-[14pt] font-normal"
                  : print
                    ? "text-[10pt] font-normal"
                    : "text-[11px] font-normal text-muted-foreground"
              }
            >
              לקוח
            </div>
          </th>
          {table.columns.map((c, i) => (
            <th
              key={c.productId}
              className={`${border} p-0 align-bottom ${print ? "" : "bg-card-muted"}`}
              style={print ? { backgroundColor: "#e6e6e6" } : undefined}
            >
              {flatAt(i) ? (
                // שם ישר: מילה בשורה, עד 5 שורות (בדף העוגות — בלי הגבלה, הכותרת לפי השם הארוך);
                // מילה ארוכה מהעמודה נשברת במקום להיחתך.
                <div
                  className={
                    large
                      ? "text-center text-[18pt] leading-[1.05] font-bold break-words"
                      : "line-clamp-5 text-center text-[12pt] leading-[1.05] font-bold break-words"
                  }
                >
                  {columnName(c)}
                </div>
              ) : (
                // שם המוצר מסובב — כך העמודה צרה כמו הכמות (החלטה 40).
                <div
                  className={`mx-auto overflow-hidden text-start font-bold ${print ? "text-[14pt] leading-none" : "text-[11px] leading-[1.1] text-heading"}`}
                  style={{
                    writingMode: "vertical-rl",
                    transform: "rotate(180deg)",
                    height: print ? `${MATRIX_MM.head - 6}mm` : "120px",
                    maxWidth: print ? `${MATRIX_MM.qtyCol - 1}mm` : "40px",
                  }}
                >
                  {columnName(c)}
                </div>
              )}
              <div
                className={`border-t px-0.5 text-center tabular-nums ${large ? "border-black text-[12pt]" : print ? "border-black text-[8pt]" : "border-border text-[10px] text-muted-foreground"}`}
              >
                {c.sku ?? ""}
              </div>
            </th>
          ))}
          {table.showMisc ? (
            <th
              className={`${border} px-1.5 text-start align-bottom ${print ? "text-[12pt]" : "bg-card-muted text-[12px] text-heading"}`}
              style={print ? { backgroundColor: "#e6e6e6" } : undefined}
            >
              שונות
              <div
                className={
                  print
                    ? "text-[9pt] font-normal"
                    : "text-[10.5px] font-normal text-muted-foreground"
                }
              >
                מוצרים שרק לקוח אחד הזמין
              </div>
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => [
          <tr key={row.customer.key} style={{ height: mm(row.heightMm) }}>
            <td
              className={`${border}${joined(row)} overflow-hidden px-1.5 text-ellipsis whitespace-nowrap ${large ? "text-[18pt]" : print ? "text-[12pt]" : "py-1.5 text-[12.5px]"}`}
            >
              {/* שם הלקוח מודגש; הקוד רגיל וקטן יותר. */}
              <span
                className={
                  large
                    ? "me-1.5 text-[14pt]"
                    : print
                      ? "me-1 text-[10pt]"
                      : "me-1.5 text-[11px] text-muted-foreground"
                }
              >
                {row.customer.customerCode ?? ""}
              </span>
              <span className="font-bold">
                {row.customer.branchName ? `${row.customer.branchName} · ` : ""}
                {shortName(row.customer.customerName)}
              </span>
            </td>
            {table.columns.map((c) => (
              <td
                key={c.productId}
                className={`${border}${joined(row)} p-0 text-center font-bold tabular-nums ${large ? "text-[18pt]" : print ? "text-[14pt]" : "text-[13px] text-heading"}`}
              >
                {matrixQty(row.qty.get(c.productId))}
              </td>
            ))}
            {table.showMisc ? (
              <td
                className={`${border}${joined(row)} px-1 leading-[1.15] ${print ? "text-[11pt]" : "text-[12px]"}`}
              >
                {row.misc.map((item) => `${item.productName} ${matrixQty(item.qty)}`).join(" · ")}
              </td>
            ) : null}
          </tr>,
          row.noteMm > 0 ? (
            <tr key={`${row.customer.key}-note`} style={{ height: mm(row.noteMm) }}>
              <td
                colSpan={span}
                className={`${border} border-t-0 px-1.5 py-0.5 ${print ? "border-b-[3px]" : "border-b-2"}`}
              >
                {/* הערת ההזמנה — מסגרת עבה וכתב מודגש, כמו בשאר הדוחות (החלטה 36). */}
                <div
                  className={
                    large
                      ? "border-[3px] border-black px-1.5 text-[18pt] leading-[1.2] font-bold"
                      : print
                        ? "border-[3px] border-black px-1.5 text-[12pt] leading-[1.2] font-bold"
                        : "text-[12px] font-bold text-foreground"
                  }
                >
                  <AlertTriangle className="me-1 inline-block size-[1em] align-[-0.15em]" />
                  {noteText(row.customer)}
                </div>
              </td>
            </tr>
          ) : null,
        ])}
        {showTotals ? (
          <tr style={{ height: mm(totalMm) }}>
            <td
              className={`${border} px-1.5 font-extrabold ${large ? "text-[18pt]" : print ? "text-[12pt]" : "bg-card-muted text-[12.5px] text-heading"}`}
              style={print ? { backgroundColor: "#e6e6e6" } : undefined}
            >
              סה״כ
            </td>
            {table.columns.map((c) => (
              <td
                key={c.productId}
                className={`${border} p-0 text-center font-extrabold tabular-nums ${large ? "text-[18pt]" : print ? "text-[12pt]" : "bg-card-muted text-[12.5px] text-heading"}`}
                style={print ? { backgroundColor: "#e6e6e6" } : undefined}
              >
                {matrixQty(table.totals.get(c.productId))}
              </td>
            ))}
            {table.showMisc ? (
              <td
                className={`${border} ${print ? "" : "bg-card-muted"}`}
                style={print ? { backgroundColor: "#e6e6e6" } : undefined}
              />
            ) : null}
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}
