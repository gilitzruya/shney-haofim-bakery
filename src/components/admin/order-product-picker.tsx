import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { AdminShell } from "@/components/admin/admin-shell";
import { PageTitleBar, Section } from "@/components/app/app-shell";
import { Button } from "@/components/app/button";
import { EmptyState } from "@/components/app/card";
import { ProductCard } from "@/components/app/product-card";
import { Tabs } from "@/components/app/tabs";
import type { Product } from "@/data/catalog";
import { formatPrice } from "@/lib/format";
import { priceFor } from "@/lib/admin/pricing";
import { useCatalog } from "@/hooks/use-catalog";

/** גובה הכותרת הדביקה (ניווט + כותרת + קטגוריות + חיפוש) — נקודת הייחוס לגלילה. */
function headerOffset() {
  if (typeof document === "undefined") return 150;
  const header = document.querySelector("header");
  return header ? Math.round(header.getBoundingClientRect().height) : 150;
}

/** בורר מוצרים לצד הניהול — תצוגה זהה לקטלוג של הלקוח, כולל כותרת דביקה עם הקטגוריות
 * והחיפוש וקטגוריה פעילה שעוקבת אחרי הגלילה. עוטף את עצמו ב-`AdminShell`. */
export function OrderProductPicker({
  quantities,
  onSetQty,
  onBumpQty,
  onDone,
  total,
  priceMap,
}: {
  quantities: Record<string, number>;
  onSetQty: (productId: string, qty: number) => void;
  onBumpQty: (productId: string, delta: number) => void;
  onDone: () => void;
  total: number;
  /** מחירון הלקוח (productId → price); מוצר בלי חריגה מוצג במחיר הקטלוג. */
  priceMap: Record<string, number> | undefined;
}) {
  const { categories: catalogCategories } = useCatalog();
  // מחיר הלקוח בפועל גם בבורר, לא רק בסיכום.
  const CATEGORIES = useMemo(
    () =>
      catalogCategories.map((c) => ({
        ...c,
        products: c.products.map((p): Product => ({ ...p, price: priceFor(p, priceMap) })),
      })),
    [catalogCategories, priceMap],
  );
  const [category, setCategory] = useState(CATEGORIES[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  // בזמן גלילה יזומה לקטגוריה — לא לעדכן את הטאב הפעיל לפי הגלילה (אחרת הוא "קופץ" בדרך).
  const lockRef = useRef(false);

  const searching = query.trim().length > 0;
  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return CATEGORIES.flatMap((c) => c.products).filter(
      (p) => p.name.includes(q) || (p.sku ?? "").includes(q),
    );
  }, [query, CATEGORIES]);

  useEffect(() => {
    if (searching) return;
    const onScroll = () => {
      if (lockRef.current) return;
      const anchor = headerOffset() + 12;
      let current = CATEGORIES[0]?.id ?? "";
      for (const c of CATEGORIES) {
        const el = sectionRefs.current[c.id];
        if (!el) continue;
        if (el.getBoundingClientRect().top <= anchor) current = c.id;
      }
      setCategory((prev) => (prev === current ? prev : current));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [searching, CATEGORIES]);

  const goToCategory = (id: string) => {
    setCategory(id);
    if (!sectionRefs.current[id]) return;
    lockRef.current = true;
    const scrollToSection = () => {
      const node = sectionRefs.current[id];
      if (!node) return;
      const top = node.getBoundingClientRect().top + window.scrollY - headerOffset() - 6;
      window.scrollTo({ top: Math.max(top, 0), behavior: "smooth" });
    };
    requestAnimationFrame(scrollToSection);
    window.setTimeout(scrollToSection, 120);
    window.setTimeout(() => {
      lockRef.current = false;
    }, 900);
  };

  const selectedCount = Object.keys(quantities).filter((id) => (quantities[id] ?? 0) > 0).length;

  return (
    <AdminShell
      header={
        <>
          {/* בדסקטופ — כמו בקטלוג של הלקוח: הכותרת והקטגוריות בשורה אחת על כל הרוחב, והחיפוש
              בשורה משלו, מיושר לכרטיסי המוצרים. */}
          <div className="lg:flex lg:items-center lg:gap-5 lg:px-8 lg:pt-2 lg:pb-1.5">
            <PageTitleBar
              title="בחירת מוצרים"
              onBack={onDone}
              className="lg:mx-0 lg:w-auto lg:max-w-none lg:shrink-0 lg:p-0"
            />
            {searching ? null : (
              <div className="mx-auto w-full max-w-5xl px-3.5 pb-2.5 md:px-5 lg:mx-0 lg:max-w-none lg:min-w-0 lg:flex-1 lg:p-0">
                <Tabs
                  tabs={CATEGORIES.map((c) => ({ id: c.id, label: c.name }))}
                  value={category}
                  onChange={goToCategory}
                />
              </div>
            )}
          </div>
          <div className="mx-auto w-full max-w-5xl px-3.5 pb-1 md:px-5 lg:pb-2">
            <div className="relative lg:w-[400px] lg:max-w-full">
              <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="חיפוש מוצר"
                aria-label="חיפוש מוצר"
                className="h-[42px] w-full rounded-xl border border-border bg-card pe-9 ps-3.5 text-[13px] text-foreground outline-none focus:border-primary"
              />
            </div>
          </div>
        </>
      }
    >
      <Section className="pb-28">
        <div className="mt-3.5">
          {searching ? (
            searchResults.length === 0 ? (
              <EmptyState title="לא נמצאו מוצרים" description="נסו לחפש בשם אחר או לבחור קטגוריה." />
            ) : (
              searchResults.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  qty={quantities[p.id] ?? 0}
                  onChange={(delta) => onBumpQty(p.id, delta)}
                  onSetQty={(qty) => onSetQty(p.id, qty)}
                />
              ))
            )
          ) : (
            CATEGORIES.map((c) => (
              <section
                key={c.id}
                ref={(el) => {
                  sectionRefs.current[c.id] = el;
                }}
                className="pt-1"
              >
                <h2 className="mb-2 mt-2 text-[14px] font-bold text-heading">{c.name}</h2>
                {c.products.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    qty={quantities[p.id] ?? 0}
                    onChange={(delta) => onBumpQty(p.id, delta)}
                    onSetQty={(qty) => onSetQty(p.id, qty)}
                  />
                ))}
              </section>
            ))
          )}
        </div>
      </Section>

      <div className="sticky bottom-0 border-t border-border bg-canvas px-3.5 py-3 md:px-5">
        <div className="mx-auto flex max-w-5xl items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-foreground">{selectedCount} מוצרים בהזמנה</div>
            <div className="text-[15px] font-bold text-heading">
              {formatPrice(total)}{" "}
              <span className="text-[10.5px] font-normal text-muted-foreground">(לפני מע״מ)</span>
            </div>
          </div>
          <Button size="lg" onClick={onDone}>
            סיום הוספת מוצרים
          </Button>
        </div>
      </div>
    </AdminShell>
  );
}
