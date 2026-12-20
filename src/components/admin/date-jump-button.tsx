import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/app/button";
import { DateCalendar } from "@/components/app/date-calendar";
import { Modal } from "@/components/app/modal";
import { isoFromToday, tomorrowIso } from "@/lib/admin/dates";
import { formatDate, formatWeekday } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * התאריך שבמרכז בורר היום (הזמנות ודוחות): לחיצה פותחת לוח שנה וקופצת ישר לכל תאריך,
 * גם בחודשים שעברו — בלי לדפדף יום-יום (החלטה 52).
 */
export function DateJumpButton({
  date,
  onChange,
  className,
}: {
  date: string;
  onChange: (iso: string) => void;
  className?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const pick = (iso: string) => {
    setOpen(false);
    if (iso !== date) onChange(iso);
  };

  return (
    <>
      <button
        type="button"
        aria-label="בחירת תאריך"
        onClick={() => setOpen(true)}
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-[8px] px-1.5 text-[13.5px] font-bold text-heading hover:bg-primary-soft",
          className,
        )}
      >
        <CalendarDays className="size-4 text-primary" />
        {formatWeekday(date)}, {formatDate(date)}
      </button>

      {/* portal: הבורר יושב בכותרת דביקה עם backdrop-blur, שהופכת אותה למכל של fixed — בלי portal החלון נחתך בתוכה. */}
      {open
        ? createPortal(
            <Modal open title="מעבר לתאריך" onClose={() => setOpen(false)} xClose>
              <DateCalendar value={date} onSelect={pick} isEnabled={() => true} allowPast />
              <div className="flex gap-2.5">
                <Button variant="secondary" className="flex-1 font-semibold" onClick={() => pick(isoFromToday(0))}>
                  היום
                </Button>
                <Button variant="secondary" className="flex-1 font-semibold" onClick={() => pick(tomorrowIso())}>
                  מחר
                </Button>
              </div>
            </Modal>,
            document.body,
          )
        : null}
    </>
  );
}
