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
import type { AdminDraftKind } from "@/hooks/use-admin-drafts";

/**
 * אישור מחיקת טיוטת ניהול (החלטה 39) — אותו חלון מדף הבית, מכרטיס הלקוח וממסך ההזמנה.
 * `target` = הטיוטה שמוחקים (null = סגור). המחיקה עצמה אצל המסך שקרא, כי כל מסך צריך לעשות
 * משהו אחר אחריה.
 */
export function DeleteDraftDialog({
  target,
  onClose,
  onConfirm,
}: {
  target: { customerName: string; kind: AdminDraftKind } | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent dir="rtl" className="text-right">
        <AlertDialogHeader>
          <AlertDialogTitle>למחוק את הטיוטה?</AlertDialogTitle>
          <AlertDialogDescription>
            {target?.kind === "recurring" ? "ההזמנה הקבועה" : "ההזמנה"} שהתחלתם עבור {target?.customerName} ולא
            סיימתם תימחק, עם כל המוצרים שבה. אי אפשר לשחזר אותה.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:justify-start">
          <AlertDialogCancel>חזרה</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>מחיקת הטיוטה</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
