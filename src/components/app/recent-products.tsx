import { Card } from "@/components/app/card";
import { ProductPlaceholder, QuantityStepper } from "@/components/app/product-card";
import type { Product } from "@/data/catalog";
import { formatPrice, unitLabel } from "@/lib/format";

/** "מוצרים שהזמנת לאחרונה" (PRD החלטה 27) — מוצרים בכמות 0 מתחת להזמנה, "+" מוסיף להזמנה.
 * `products` כבר מסוננים (זמינים, לא בהזמנה) ומתומחרים לפי מחירון הלקוח. */
export function RecentProductsSuggestions({
  title,
  products,
  onAdd,
}: {
  title: string;
  products: Product[];
  onAdd: (product: Product, qty: number) => void;
}) {
  if (products.length === 0) return null;
  return (
    <div className="mt-5">
      <h3 className="text-[15px] font-bold text-foreground">{title}</h3>
      <p className="mt-0.5 mb-2 text-[12px] text-muted-foreground">
        לא כלולים בהזמנה הזו. לחיצה על + מוסיפה את המוצר להזמנה.
      </p>
      <div className="flex flex-col gap-2">
        {products.map((product) => (
          <Card key={product.id} className="flex items-center gap-2.5">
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
              <div className="truncate text-[15px] font-bold text-foreground">{product.name}</div>
              <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                קוד פריט:{" "}
                <span className="font-semibold text-foreground">{product.sku ?? product.id}</span>
              </div>
              <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                {formatPrice(product.price)} ל{unitLabel(product.unit)}
              </div>
            </div>
            <QuantityStepper
              product={{ unit: product.unit }}
              qty={0}
              compact
              onChange={(delta) => onAdd(product, delta)}
              onSetQty={(qty) => onAdd(product, qty)}
            />
          </Card>
        ))}
      </div>
    </div>
  );
}
