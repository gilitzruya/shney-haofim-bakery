import type { RoundId } from "@/data/catalog";
import { useDocuments } from "@/hooks/use-documents";
import type { AdminOrderView } from "@/hooks/use-orders";
import { useAdminOrdersForDateWithRecurring } from "@/hooks/use-recurring";
import { latestIssuedDeliveryNote } from "@/lib/admin/accounting";

/** למה אי אפשר לאחד: אחת ההזמנות קבועה, או שלקיימת יש תעודת משלוח (הופקה או בהפקה). */
export type MergeBlock = "recurring" | "document";

/** כמו בשרת (fn_admin_lock_merge_target): `pending` ישן מזה הוא הפקה שנתקעה ולא חוסם. */
const PENDING_NOTE_MS = 5 * 60_000;

/** ההזמנה שכבר קיימת ללקוח באותו יום+סבב+סניף — כשהמנהל יוצר הזמנה או מעביר אליו הזמנה קיימת
 * (החלטה 47). `mergeBlock` null = אפשר להציע איחוד. השרת בודק שוב בשמירה. */
export function useSameDayOrder({
  customerId,
  date,
  round,
  branchId,
  excludeOrderId,
  isRecurring = false,
}: {
  customerId: string;
  date: string;
  round: RoundId | null;
  branchId: string | null;
  excludeOrderId?: string | undefined;
  /** ההזמנה שמעבירים היא מופע של הזמנה קבועה — לא מתאחדת. */
  isRecurring?: boolean | undefined;
}): {
  existing: AdminOrderView | undefined;
  mergeBlock: MergeBlock | null;
  issuedNumber: string | undefined;
  isLoading: boolean;
} {
  const { views, isLoading } = useAdminOrdersForDateWithRecurring(date);
  const { documents } = useDocuments();

  const matches = views
    .filter(
      ({ order }) =>
        order.customerId === customerId &&
        order.status === "approved" &&
        order.round === round &&
        (order.branch?.id ?? null) === branchId &&
        order.id !== excludeOrderId,
    )
    .sort((a, b) => a.order.createdAt.localeCompare(b.order.createdAt));
  const hasNote = (view: AdminOrderView) =>
    documents.some(
      (d) =>
        d.orderId === view.order.id &&
        d.type === "delivery_note" &&
        (d.status === "issued" ||
          (d.status === "pending" &&
            Date.now() - new Date(d.createdAt).getTime() < PENDING_NOTE_MS)),
    );
  const mergeable = matches.find((view) => view.order.source !== "recurring" && !hasNote(view));
  const existing = mergeable ?? matches[0];

  return {
    existing,
    mergeBlock:
      isRecurring || (!mergeable && existing?.order.source === "recurring")
        ? "recurring"
        : mergeable
          ? null
          : "document",
    issuedNumber: existing
      ? latestIssuedDeliveryNote(documents, existing.order.id)?.number
      : undefined,
    isLoading,
  };
}
