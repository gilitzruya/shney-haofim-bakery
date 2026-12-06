import { useMemo, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TextInput } from "@/components/app/form-controls";

/** פריט ברשימת הבחירה: קטגוריה, או לקוח (קוד + סניף · שם). */
export interface ReportFilterItem {
  id: string;
  label: string;
  code?: string | null | undefined;
}

/**
 * סינון דוח החלוקה (החלטה 40) — חלון אחד לקטגוריות וללקוחות: רשימת תיבות סימון מתוך מה שהוזמן
 * ביום ובסבב שנבחרו, "סימון הכול"/"ניקוי הסימון", וחיפוש כשהרשימה ארוכה (לקוחות).
 * באותו מבנה כמו חלון הדפסת התעודות. הבחירה נכנסת לתוקף ב"הצגה"; בלי סימון = הכול.
 */
export function ReportFilterDialog({
  open,
  onOpenChange,
  title,
  description,
  allLabel,
  emptyLabel,
  searchPlaceholder,
  items,
  value,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  allLabel: string;
  emptyLabel: string;
  /** בלי — אין שדה חיפוש (רשימה קצרה, כמו הקטגוריות). */
  searchPlaceholder?: string | undefined;
  items: ReportFilterItem[];
  value: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto text-right">
        <AlertDialogHeader className="text-right">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {/* הגוף נבנה מחדש בכל פתיחה — מתחיל מהבחירה הנוכחית, בלי חיפוש ישן. */}
        {open ? (
          <FilterBody
            allLabel={allLabel}
            emptyLabel={emptyLabel}
            searchPlaceholder={searchPlaceholder}
            items={items}
            value={value}
            onChange={onChange}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function FilterBody({
  allLabel,
  emptyLabel,
  searchPlaceholder,
  items,
  value,
  onChange,
}: {
  allLabel: string;
  emptyLabel: string;
  searchPlaceholder: string | undefined;
  items: ReportFilterItem[];
  value: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [selected, setSelected] = useState(() => new Set(value));
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim();
    if (!q) return items;
    return items.filter((item) => [item.code ?? "", item.label].some((s) => s.includes(q)));
  }, [items, query]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allShownSelected = shown.length > 0 && shown.every((item) => selected.has(item.id));
  const toggleShown = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const item of shown) {
        if (allShownSelected) next.delete(item.id);
        else next.add(item.id);
      }
      return next;
    });

  return (
    <>
      {searchPlaceholder ? (
        <TextInput
          type="search"
          placeholder={searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      ) : null}

      <div className="flex min-h-0 flex-col gap-1.5">
        <div className="flex items-center justify-between px-1 text-[12px]">
          <span className="font-semibold text-heading">
            {selected.size === 0 ? allLabel : `נבחרו ${selected.size} מתוך ${items.length}`}
          </span>
          <button type="button" onClick={toggleShown} className="font-bold text-primary">
            {allShownSelected ? "ניקוי הסימון" : "סימון הכול"}
          </button>
        </div>
        <div className="max-h-[45dvh] overflow-y-auto rounded-[14px] border border-border">
          {shown.length === 0 ? (
            <p className="px-3 py-2.5 text-[12.5px] text-muted-foreground">{emptyLabel}</p>
          ) : (
            shown.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-2.5 border-b border-dashed border-border px-3 py-2.5 last:border-b-0"
              >
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggle(item.id)}
                  className="size-4 shrink-0"
                />
                <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
                  {item.code ? (
                    <span className="me-1.5 text-[11px] text-muted-foreground tabular-nums">
                      {item.code}
                    </span>
                  ) : null}
                  {item.label}
                </span>
              </label>
            ))
          )}
        </div>
      </div>

      <AlertDialogFooter className="gap-2 sm:justify-start">
        <AlertDialogCancel>חזרה</AlertDialogCancel>
        <AlertDialogAction onClick={() => onChange(selected)}>הצגה</AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}
