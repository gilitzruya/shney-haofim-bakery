import { Card, EmptyState } from "@/components/app/card";
import { ProductPlaceholder, QuantityStepper } from "@/components/app/product-card";
import { findProduct, type ROUNDS, type RoundId } from "@/data/catalog";
import { priceFor } from "@/lib/admin/pricing";
import { clampQty, formatPrice, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";

/** בורר סבב מתוך הסבבים המורשים ללקוח — משותף להזמנה בשם לקוח ולעריכת הזמנה קבועה. */
export function RoundPicker({
  rounds,
  value,
  onChange,
}: {
  rounds: readonly (typeof ROUNDS)[number][];
  value: RoundId | null;
  onChange: (round: RoundId) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[12px] font-semibold text-muted-foreground">סבב אספקה</div>
      {rounds.length === 0 ? (
        <div className="text-[12.5px] text-destructive">
          ללקוח אין הרשאת סבב. יש לעדכן בכרטיס הלקוח.
        </div>
      ) : (
        <div className="flex flex-col gap-2 md:flex-row">
          {rounds.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onChange(r.id)}
              className={cn(
                "flex flex-1 items-center justify-between rounded-xl border px-3.5 py-3 text-start",
                value === r.id
                  ? "border-[1.5px] border-primary bg-primary-soft"
                  : "border-border bg-card",
              )}
            >
              <span className="text-[13.5px] font-semibold text-foreground">{r.label}</span>
              <span className="text-[12px] text-muted-foreground">{r.time}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** רשימת מוצרים עם stepper לכל שורה + סה"כ לפני מע"מ, לפי המחירים המיוחדים של הלקוח. */
export function OrderLinesEditor({
  lines,
  priceMap,
  total,
  onSetQty,
  readOnly = false,
}: {
  lines: { productId: string; qty: number }[];
  priceMap: Record<string, number> | undefined;
  total: number;
  onSetQty: (productId: string, qty: number) => void;
  readOnly?: boolean | undefined;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        {lines.length === 0 ? (
          <EmptyState
            title="אין מוצרים בהזמנה"
            description="אפשר להוסיף מוצרים בכפתור הוספת מוצרים."
          />
        ) : (
          lines.map((line) => {
            const product = findProduct(line.productId);
            if (!product) return null;
            const unitPrice = priceFor(product, priceMap);
            return (
              <Card key={line.productId} className="flex items-center gap-2.5">
                {product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    loading="lazy"
                    className="aspect-square size-[56px] shrink-0 rounded-[10px] object-contain"
                  />
                ) : (
                  <ProductPlaceholder className="size-[56px]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-bold text-foreground">
                    {product.name}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                    קוד פריט:{" "}
                    <span className="font-semibold text-foreground">
                      {product.sku ?? product.id}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {formatQty(line.qty, product.unit)} × {formatPrice(unitPrice)} ={" "}
                    <span className="font-semibold text-foreground">
                      {formatPrice(unitPrice * line.qty)}
                    </span>
                  </div>
                </div>
                {readOnly ? null : (
                  <QuantityStepper
                    product={product}
                    qty={line.qty}
                    compact
                    onChange={(delta) => onSetQty(product.id, clampQty(product, line.qty + delta))}
                    onSetQty={(qty) => onSetQty(product.id, qty)}
                  />
                )}
              </Card>
            );
          })
        )}
      </div>

      <Card className="mt-3 bg-card-muted">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-foreground">
            סה״כ <span className="text-[11px] font-normal text-muted-foreground">(לפני מע״מ)</span>
          </span>
          <span className="text-[19px] font-bold text-heading">{formatPrice(total)}</span>
        </div>
      </Card>
    </>
  );
}
