import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/api/client";
import { ROUNDS, type RoundId } from "@/data/catalog";
import type { Json } from "@/lib/supabase/database.types";

/**
 * טיוטת ניהול להזמנה בשם לקוח (PRD החלטה 34) — טבלה `admin_order_drafts`, ניהול בלבד (RLS).
 * מסך "הזמנה בשם לקוח" שומר אליה אוטומטית תוך כדי עבודה, ומוחק אותה כשההזמנה נוצרת. טיוטה אחת
 * מכל סוג ללקוח. זו לא הזמנה: הלקוח לא רואה אותה, והיא לא בדוחות ובתעודות.
 */

export type AdminDraftKind = "onetime" | "recurring";

/** מצב המסך כפי שנשמר. כל שדה יכול להיות חסר או לא תקף — השחזור בודק כל אחד. */
export interface AdminDraftPayload {
  date?: string | undefined;
  round?: RoundId | undefined;
  branchId?: string | undefined;
  note?: string | undefined;
  name?: string | undefined;
  weekdays?: number[] | undefined;
  quantities: Record<string, number>;
}

export interface AdminOrderDraft {
  customerId: string;
  customerName: string;
  customerCode: string | null;
  kind: AdminDraftKind;
  payload: AdminDraftPayload;
  updatedAt: string;
}

const draftsQueryKey = ["admin-order-drafts"] as const;

function isRecord(value: Json | undefined): value is { [key: string]: Json | undefined } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toPayload(json: Json): AdminDraftPayload {
  if (!isRecord(json)) return { quantities: {} };
  const text = (key: string) => {
    const value = json[key];
    return typeof value === "string" ? value : undefined;
  };
  const quantities: Record<string, number> = {};
  const rawQuantities = json["quantities"];
  if (isRecord(rawQuantities)) {
    for (const [productId, qty] of Object.entries(rawQuantities)) {
      if (typeof qty === "number" && qty > 0) quantities[productId] = qty;
    }
  }
  const rawWeekdays = json["weekdays"];
  const round = ROUNDS.find((r) => r.id === text("round"))?.id;
  return {
    date: text("date"),
    round,
    branchId: text("branchId"),
    note: text("note"),
    name: text("name"),
    weekdays: Array.isArray(rawWeekdays)
      ? rawWeekdays.filter((d): d is number => typeof d === "number")
      : undefined,
    quantities,
  };
}

function toJson(payload: AdminDraftPayload): Json {
  const json: { [key: string]: Json } = { quantities: payload.quantities };
  if (payload.date !== undefined) json["date"] = payload.date;
  if (payload.round !== undefined) json["round"] = payload.round;
  if (payload.branchId !== undefined) json["branchId"] = payload.branchId;
  if (payload.note !== undefined) json["note"] = payload.note;
  if (payload.name !== undefined) json["name"] = payload.name;
  if (payload.weekdays !== undefined) json["weekdays"] = payload.weekdays;
  return json;
}

/** כל טיוטות הניהול (לדף הבית), או של לקוח אחד (לכרטיס הלקוח ולמסך ההזמנה). */
export function useAdminOrderDrafts(customerId?: string | undefined) {
  const query = useQuery({
    queryKey: [...draftsQueryKey, customerId ?? "all"] as const,
    queryFn: async (): Promise<AdminOrderDraft[]> => {
      let request = supabase
        .from("admin_order_drafts")
        .select("customer_id, kind, payload, updated_at, customer:customers(name, code)")
        .order("updated_at", { ascending: false });
      if (customerId) request = request.eq("customer_id", customerId);
      const { data, error } = await request;
      if (error) throw error;
      return (data ?? []).map((row) => ({
        customerId: row.customer_id,
        customerName: row.customer?.name ?? "",
        customerCode: row.customer?.code ?? null,
        kind: row.kind === "recurring" ? "recurring" : "onetime",
        payload: toPayload(row.payload),
        updatedAt: row.updated_at,
      }));
    },
  });
  return { drafts: query.data ?? [], isLoading: query.isLoading, isFetched: query.isFetched };
}

/** שמירה (יצירה או עדכון) של טיוטת הלקוח מהסוג הזה. */
export function useSaveAdminOrderDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      customerId,
      kind,
      payload,
    }: {
      customerId: string;
      kind: AdminDraftKind;
      payload: AdminDraftPayload;
    }) => {
      const { error } = await supabase
        .from("admin_order_drafts")
        .upsert(
          { customer_id: customerId, kind, payload: toJson(payload) },
          { onConflict: "customer_id,kind" },
        );
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: draftsQueryKey }),
  });
}

export function useDeleteAdminOrderDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ customerId, kind }: { customerId: string; kind: AdminDraftKind }) => {
      const { error } = await supabase
        .from("admin_order_drafts")
        .delete()
        .eq("customer_id", customerId)
        .eq("kind", kind);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: draftsQueryKey }),
  });
}
