import { useState } from "react";
import { toast } from "sonner";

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
import { branchName, type Customer } from "@/hooks/use-customers";
import { useDocuments } from "@/hooks/use-documents";
import { useCancelOrder } from "@/hooks/use-orders";
import {
  useCancelRecurring,
  useCustomerRecurring,
  useOpenRecurringDeliveries,
  type RecurringOrder,
} from "@/hooks/use-recurring";
import { latestIssuedDeliveryNote } from "@/lib/admin/accounting";
import { errorMessage } from "@/lib/error-message";
import { formatLongDate, orderNumberLabel, weekdaysLabel } from "@/lib/format";
import { otherActiveRecurring } from "@/lib/recurring";

/**
 * אישור ביטול הזמנה קבועה בניהול (החלטה 41) — אותו חלון מכרטיס הלקוח וממסך ההזמנה הקבועה.
 * מציג מה בדיוק מתבטל, מה נשאר פעיל לאותו סניף, והזמנות שכבר נוצרו ואפשר לבטל יחד איתה.
 */
export function CancelRecurringDialog({
  customer,
  target,
  onClose,
  onCancelled,
}: {
  customer: Customer;
  target: RecurringOrder | null;
  onClose: () => void;
  onCancelled?: (() => void) | undefined;
}) {
  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      {target ? (
        <CancelRecurringContent
          key={target.id}
          customer={customer}
          rec={target}
          onDone={() => {
            onClose();
            onCancelled?.();
          }}
        />
      ) : null}
    </AlertDialog>
  );
}

function CancelRecurringContent({
  customer,
  rec,
  onDone,
}: {
  customer: Customer;
  rec: RecurringOrder;
  onDone: () => void;
}) {
  const { recurring } = useCustomerRecurring(customer.id);
  const { deliveries, isChecking, error } = useOpenRecurringDeliveries(rec.id);
  const { documents } = useDocuments();
  const cancelRecurring = useCancelRecurring();
  const cancelOrder = useCancelOrder();
  // ברירת המחדל: לא מבטלים הזמנה שאולי כבר בייצור. המנהל מסמן במפורש.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [working, setWorking] = useState(false);

  const branch = branchName(customer, rec.branchId);
  const others = otherActiveRecurring(recurring, rec);

  const toggle = (orderId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(orderId)) next.add(orderId);
      return next;
    });

  const confirm = async () => {
    setWorking(true);
    try {
      await cancelRecurring.mutateAsync(rec.id);
    } catch (err) {
      toast.error(errorMessage(err, "ביטול ההזמנה הקבועה נכשל"));
      setWorking(false);
      return;
    }
    const failed: string[] = [];
    const chosen = deliveries.filter((d) => selected.has(d.orderId));
    for (const d of chosen) {
      try {
        await cancelOrder.mutateAsync(d.orderId);
      } catch {
        failed.push(orderNumberLabel(d.number));
      }
    }
    if (failed.length) {
      toast.error(`ההזמנה הקבועה בוטלה, אבל לא הצלחנו לבטל את: ${failed.join(", ")}`);
    } else {
      toast.success(
        chosen.length ? "ההזמנה הקבועה וההזמנות שסומנו בוטלו" : "ההזמנה הקבועה בוטלה",
      );
    }
    onDone();
  };

  return (
    <AlertDialogContent dir="rtl" className="text-right">
      <AlertDialogHeader>
        <AlertDialogTitle>לבטל את ההזמנה הקבועה?</AlertDialogTitle>
        <AlertDialogDescription>
          האספקות של {customer.name}
          {branch ? `, סניף ${branch},` : ""} בימים {weekdaysLabel(rec.weekdays)} ייפסקו.
        </AlertDialogDescription>
      </AlertDialogHeader>

      {others.length ? (
        <div className="rounded-[10px] bg-destructive-bg px-3 py-2.5 text-[12.5px] font-semibold text-destructive">
          שימו לב: {branch ? "לסניף הזה" : "ללקוח"} נשארת הזמנה קבועה פעילה לימים{" "}
          {others.map((r) => weekdaysLabel(r.weekdays)).join(" · ")}. יש לבטל אותה בנפרד.
        </div>
      ) : null}

      {deliveries.length ? (
        <div className="flex flex-col gap-1.5">
          <div className="text-[12.5px] text-muted-foreground">
            הזמנות שכבר נוצרו ממנה יסופקו כרגיל. סמנו את מה שצריך לבטל גם:
          </div>
          <div className="max-h-[35dvh] overflow-y-auto rounded-[14px] border border-border">
            {deliveries.map((d) => {
              const note = latestIssuedDeliveryNote(documents, d.orderId);
              return (
                <label
                  key={d.orderId}
                  className="flex cursor-pointer items-start gap-2.5 border-b border-dashed border-border px-3 py-2.5 last:border-b-0"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(d.orderId)}
                    disabled={working}
                    onChange={() => toggle(d.orderId)}
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[13px] font-semibold text-foreground">
                      {formatLongDate(d.date)} · {orderNumberLabel(d.number)}
                    </span>
                    {note ? (
                      <span className="text-[11px] text-destructive">
                        הופקה תעודה {note.number} — בביטול יש לבטל אותה ידנית בריווחית
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}
      {error ? (
        <div className="text-[12px] text-destructive">
          לא הצלחנו לבדוק אם כבר נוצרו ממנה הזמנות. כדאי לבדוק במסך ההזמנות.
        </div>
      ) : null}

      <AlertDialogFooter className="gap-2 sm:justify-start">
        <AlertDialogCancel disabled={working}>השארה</AlertDialogCancel>
        <AlertDialogAction
          disabled={working || isChecking}
          onClick={(e) => {
            // החלון נשאר פתוח עד שהביטול באמת נשמר.
            e.preventDefault();
            void confirm();
          }}
        >
          ביטול ההזמנה הקבועה
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
