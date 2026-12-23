import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/api/client";
import type { RoundId, Unit } from "@/data/catalog";

export type OrderStatus = "draft" | "approved" | "completed" | "cancelled";
export type OrderSource = "manual" | "recurring" | "admin";

export interface OrderLine {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  qty: number;
  unitPrice: number;
}

/** הסניף שההזמנה שייכת אליו (החלטה 25) — שם וכתובת להצגה; null ללקוח בלי סניפים. */
export interface OrderBranch {
  id: string;
  name: string;
  address: string | null;
  /** מספר לקוח משלו בריווחית (החלטה 54) — התעודה יוצאת עליו; null = קוד הלקוח. */
  rivhit_code: string | null;
}

/** למה הלקוח לא יכול לשנות/לבטל הזמנה מאושרת (החלטה 46) — מחושב בשרת (`customer_edit_lock`),
 * שם גם נאכף. null = פתוחה לשינוי. */
export type CustomerEditLock = "status" | "cutoff" | "document" | "blocked";

export interface Order {
  id: string;
  /** מספר הזמנה רץ (1001, 1002…) — null רק במופע וירטואלי של הזמנה קבועה, שעוד לא נשמר. */
  number: number | null;
  customerId: string;
  branch: OrderBranch | null;
  /** null רק לעגלה פתוחה שעוד לא נבחר לה תאריך (טיוטה, ראו PRD §2.3). */
  date: string | null;
  round: RoundId;
  status: OrderStatus;
  note: string | null;
  source: OrderSource;
  recurringId: string | null;
  createdBy: string | null;
  createdAt: string;
  /** מתעדכן בכל שינוי בהזמנה או בשורות שלה (טריגר ב-DB) — להשוואה מול תאריך הפקת התעודה. */
  updatedAt: string;
  /** מתי הלקוח שינה/ביטל/איחד אליה אחרי האישור (החלטה 46) — null אם לא. */
  customerEditedAt: string | null;
  /** הניהול שינה את ההזמנה אחרי שנוצרה (החלטה 48). */
  adminEditedAt: string | null;
  cancelledByCustomer: boolean;
  /** מתי בוטלה, ע"י הלקוח או הניהול (החלטה 51) — null כשלא מבוטלת. */
  cancelledAt: string | null;
  /** הועברה ליום שכבר הייתה בו הזמנה, והמוצרים עברו להזמנה הזו — ע"י הלקוח (אז גם
   * `cancelledByCustomer`) או ע"י הניהול (החלטה 47). */
  mergedIntoOrderId: string | null;
  /** טיוטת עותק לעריכת ההזמנה הזו (לא "העגלה"). */
  editOfOrderId: string | null;
  customerEditLock: CustomerEditLock | null;
  lines: OrderLine[];
}

export interface AdminOrderView {
  order: Order;
  customerName: string;
  customerCode: string | null;
  customerAddress: string | null;
  customerPhone: string | null;
  itemsCount: number;
  total: number;
  /** הזמנה קבועה שעדיין לא מומשה לרשומת `orders` אמיתית — מחושבת חי, לא נשמרה (PRD §2.4).
   * ראו `useRecurringOccurrencesForDate`/`useAdminOrdersForDateWithRecurring` ב-use-recurring.ts. */
  isVirtual?: boolean | undefined;
}

type OrderLineRow = {
  product_id: string;
  product_name: string;
  sku: string | null;
  unit: string;
  qty: number;
  unit_price: number;
};

type OrderRow = {
  id: string;
  number: number;
  customer_id: string;
  branch: OrderBranch | null;
  delivery_date: string | null;
  round: string;
  status: string;
  note: string | null;
  source: string;
  recurring_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  customer_edited_at: string | null;
  admin_edited_at: string | null;
  cancelled_by_customer: boolean;
  cancelled_at: string | null;
  merged_into_order_id: string | null;
  edit_of_order_id: string | null;
  customer_edit_lock: string | null;
  order_lines: OrderLineRow[];
};

function toOrderLine(row: OrderLineRow): OrderLine {
  return {
    productId: row.product_id,
    productName: row.product_name,
    sku: row.sku,
    unit: row.unit as Unit,
    qty: row.qty,
    unitPrice: row.unit_price,
  };
}

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    number: row.number,
    customerId: row.customer_id,
    branch: row.branch ?? null,
    date: row.delivery_date,
    round: row.round as RoundId,
    status: row.status as OrderStatus,
    note: row.note,
    source: row.source as OrderSource,
    recurringId: row.recurring_id,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customerEditedAt: row.customer_edited_at,
    adminEditedAt: row.admin_edited_at,
    cancelledByCustomer: row.cancelled_by_customer,
    cancelledAt: row.cancelled_at,
    mergedIntoOrderId: row.merged_into_order_id,
    editOfOrderId: row.edit_of_order_id,
    customerEditLock: (row.customer_edit_lock as CustomerEditLock | null) ?? null,
    lines: (row.order_lines ?? []).map(toOrderLine),
  };
}

function orderTotal(order: Order): number {
  return order.lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
}

function itemsCount(order: Order): number {
  return order.lines.length;
}

/** תאריך אספקה ודאי — לשימוש רק כשההזמנה ידועה כלא-טיוטה (אכיפת DB: `delivery_date`
 * חייב להיות לא-null לכל סטטוס מלבד draft). זורק אם ההנחה הופרה, במקום להסתיר null בשקט. */
export function orderDate(order: Order): string {
  if (order.date === null) throw new Error(`order ${order.id} has no delivery date`);
  return order.date;
}

/** המאפייה היא זו ששינתה את ההזמנה אחרונה (ולא הלקוח). */
export function adminEditedLast(order: Order): boolean {
  if (!order.adminEditedAt) return false;
  return !order.customerEditedAt || new Date(order.adminEditedAt) > new Date(order.customerEditedAt);
}

/** הרשומה המבוטלת הריקה שנשארת ביום המקורי כשמופע של הזמנה קבועה הועבר ליום אחר (החלטה 47). */
export function isMovedOccurrence(order: Order): boolean {
  return order.status === "cancelled" && order.source === "recurring" && order.lines.length === 0;
}

const ORDER_SELECT =
  "id, number, customer_id, branch:customer_branches(id, name, address, rivhit_code), delivery_date, round, status, note, source, recurring_id, created_by, created_at, updated_at, customer_edited_at, admin_edited_at, cancelled_by_customer, cancelled_at, merged_into_order_id, edit_of_order_id, customer_edit_lock, order_lines(product_id, product_name, sku, unit, qty, unit_price)";

export const myOrdersQueryKey = ["orders", "mine"] as const;
export const orderQueryKey = (id: string) => ["orders", id] as const;
export const cartOrderQueryKey = ["orders", "cart"] as const;
export const adminOrdersForDateQueryKey = (date: string) => ["orders", "admin", "date", date] as const;
export const recentAdminOrdersQueryKey = ["orders", "admin", "recent"] as const;

/** כל ההזמנות של הלקוח המחובר (RLS מסנן — אין צורך בסינון מפורש). בלי טיוטות עותק של
 * עריכה (החלטה 46) — הן לא הזמנה בפני עצמה. */
export function useMyOrders() {
  const query = useQuery({
    queryKey: myOrdersQueryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(ORDER_SELECT)
        .is("edit_of_order_id", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => toOrder(row as OrderRow));
    },
  });
  return { orders: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** הזמנה בודדת — עובד גם ללקוח (הזמנה שלו בלבד) וגם לניהול (כל הזמנה), לפי RLS. */
export function useOrder(id: string | undefined) {
  const query = useQuery({
    queryKey: orderQueryKey(id ?? ""),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(ORDER_SELECT)
        .eq("id", id as string)
        .single();
      if (error) throw error;
      return toOrder(data as OrderRow);
    },
  });
  return { order: query.data, isLoading: query.isLoading, error: query.error };
}

/** העגלה הפתוחה של הלקוח המחובר (status=draft, בלי תאריך) — אם קיימת. */
export function useCartOrder() {
  const query = useQuery({
    queryKey: cartOrderQueryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(ORDER_SELECT)
        .eq("status", "draft")
        .is("delivery_date", null)
        .maybeSingle();
      if (error) throw error;
      return data ? toOrder(data as OrderRow) : null;
    },
  });
  return { cart: query.data ?? null, isLoading: query.isLoading, error: query.error };
}

type CustomerJoin = {
  name: string;
  code: string | null;
  address: string | null;
  customer_contacts: { phone: string | null; is_primary: boolean }[];
};

const CUSTOMER_JOIN_SELECT = "customers(name, code, address, customer_contacts(phone, is_primary))";

function extractCustomer(row: unknown): CustomerJoin | null {
  return (row as { customers: CustomerJoin | null }).customers;
}

function primaryPhone(customer: CustomerJoin | null): string | null {
  const contacts = customer?.customer_contacts ?? [];
  return contacts.find((c) => c.is_primary)?.phone ?? contacts[0]?.phone ?? null;
}

function toAdminOrderView(row: OrderRow, customer: CustomerJoin | null): AdminOrderView {
  const order = toOrder(row);
  return {
    order,
    customerName: customer?.name ?? "לקוח לא ידוע",
    customerCode: customer?.code ?? null,
    customerAddress: customer?.address ?? null,
    customerPhone: primaryPhone(customer),
    itemsCount: itemsCount(order),
    total: orderTotal(order),
  };
}

/** הזמנות ליום אספקה נתון, לצד הניהול — בלי טיוטות/מבוטלות (אלה שרלוונטיות לרשימת היום). */
export function useAdminOrdersForDate(date: string) {
  const query = useQuery({
    queryKey: adminOrdersForDateQueryKey(date),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .eq("delivery_date", date)
        .not("status", "in", "(draft,cancelled)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => toAdminOrderView(row as OrderRow, extractCustomer(row)));
    },
  });
  return { views: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** הזמנות שבוטלו ליום אספקה נתון (החלטה 48) — אזור נפרד בדף ההזמנות. לא נספרות בסיכומים, בדוחות
 * ובהפקת תעודות, ולכן לא חלק מ-`useAdminOrdersForDate`. */
export function useAdminCancelledOrdersForDate(date: string) {
  const query = useQuery({
    queryKey: ["orders", "admin", "cancelled", date] as const,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .eq("delivery_date", date)
        .eq("status", "cancelled")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => toAdminOrderView(row as OrderRow, extractCustomer(row)));
    },
  });
  return { views: query.data ?? [] };
}

/** כל ההזמנות של לקוח נתון (לצד הניהול, כרטיס הלקוח) — בלי טיוטות, מהחדשה לישנה. */
export function useCustomerOrders(customerId: string | undefined) {
  const query = useQuery({
    queryKey: ["orders", "admin", "byCustomer", customerId ?? ""] as const,
    enabled: !!customerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .eq("customer_id", customerId as string)
        .not("status", "eq", "draft")
        .order("delivery_date", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => toAdminOrderView(row as OrderRow, extractCustomer(row)));
    },
  });
  return { views: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** הזמנה בודדת לצד הניהול, עם שם/כתובת/טלפון הלקוח. */
export function useAdminOrderView(orderId: string | undefined) {
  const query = useQuery({
    queryKey: ["orders", "admin", "view", orderId ?? ""] as const,
    enabled: !!orderId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .eq("id", orderId as string)
        .single();
      if (error) throw error;
      return toAdminOrderView(data as OrderRow, extractCustomer(data));
    },
  });
  return { view: query.data, isLoading: query.isLoading, error: query.error };
}

/** פיד "הזמנות שנכנסו" לדף הבית של הניהול — ההזמנות האחרונות שאושרו, בכל תאריך אספקה.
 * הזמנה שהלקוח שינה עולה לראש (`feed_at`, החלטה 46). הזמנה שבוטלה נשארת, עם סימון מי ביטל
 * (החלטה 48) — חוץ מהרשומה הריקה של מופע קבוע שהועבר, שההזמנה שלה עצמה כבר בפיד. */
export function useRecentAdminOrders(limit = 30) {
  const query = useQuery({
    queryKey: recentAdminOrdersQueryKey,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .neq("status", "draft")
        .order("feed_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? [])
        .map((row) => toAdminOrderView(row as OrderRow, extractCustomer(row)))
        .filter((view) => !isMovedOccurrence(view.order));
    },
  });
  return { views: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** זוג לקוח-תאריך: ללקוח יש הזמנה (לא טיוטה/מבוטלת) לתאריך. */
export interface CustomerDay {
  customerId: string;
  date: string;
}

/** מי הזמין בכל אחד מהתאריכים — רשימת "לא הזמינו" בדף הבית (החלטות 43, 56) צריכה רק זוגות
 * לקוח-תאריך ייחודיים, לא את פרטי ההזמנות. `withRecurring` — גם הזמנות קבועות וירטואליות
 * (`fn_recurring_occurrences`), לתאריכים שעוד לא נסגרו; להיסטוריה אין צורך. מפתח תחת "orders",
 * כדי שה-Realtime ירענן גם אותו. */
export function useCustomerDaysOrdered(dates: string[], { withRecurring }: { withRecurring: boolean }) {
  const sorted = [...dates].sort();
  const query = useQuery({
    queryKey: ["orders", "admin", "customer-days", withRecurring, sorted] as const,
    enabled: dates.length > 0,
    queryFn: async (): Promise<CustomerDay[]> => {
      const pairs = new Set<string>();
      // עמודים של 1000 — מגבלת השורות של PostgREST חותכת בשקט.
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("orders")
          .select("customer_id, delivery_date")
          .in("delivery_date", sorted)
          .not("status", "in", "(draft,cancelled)")
          .order("id")
          .range(from, from + 999);
        if (error) throw error;
        for (const row of data ?? []) pairs.add(`${row.customer_id}|${row.delivery_date ?? ""}`);
        if ((data ?? []).length < 1000) break;
      }
      if (withRecurring) {
        const occurrences = await Promise.all(
          sorted.map(async (date) => {
            const { data, error } = await supabase.rpc("fn_recurring_occurrences", { p_date: date });
            if (error) throw error;
            return ((data ?? []) as { customer_id: string }[]).map((r) => `${r.customer_id}|${date}`);
          }),
        );
        for (const list of occurrences) for (const pair of list) pairs.add(pair);
      }
      return Array.from(pairs, (p) => {
        const [customerId = "", date = ""] = p.split("|");
        return { customerId, date };
      });
    },
  });
  return { days: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** טיוטות שכבר נבחר להן תאריך אך טרם אושרו, בכל הלקוחות — "דורש טיפול" בדף הבית של
 * הניהול. טיוטה בלי תאריך היא רק עגלה שהלקוח עדיין לא סיים למלא, לא פעולה תקועה. */
export function useAdminStalledDrafts() {
  const query = useQuery({
    queryKey: ["orders", "admin", "stalled-drafts"] as const,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .eq("status", "draft")
        .not("delivery_date", "is", null)
        // טיוטת עותק של עריכה ע"י הלקוח (החלטה 46) היא לא הזמנה תקועה.
        .is("edit_of_order_id", null)
        .order("delivery_date", { ascending: true });
      if (error) throw error;
      return (data ?? []).map((row) => toAdminOrderView(row as OrderRow, extractCustomer(row)));
    },
  });
  return { views: query.data ?? [], isLoading: query.isLoading, error: query.error };
}

/** הזמנות ספציפיות לפי מזהה, בכל סטטוס — לצורך יומן המסמכים (מסמך יכול להצביע גם על
 * הזמנה שבינתיים בוטלה). */
export function useOrdersByIds(orderIds: string[]) {
  const query = useQuery({
    queryKey: ["orders", "admin", "byIds", [...orderIds].sort()] as const,
    enabled: orderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(`${ORDER_SELECT}, ${CUSTOMER_JOIN_SELECT}`)
        .in("id", orderIds);
      if (error) throw error;
      const map = new Map<string, AdminOrderView>();
      for (const row of data ?? []) {
        const view = toAdminOrderView(row as OrderRow, extractCustomer(row));
        map.set(view.order.id, view);
      }
      return map;
    },
  });
  return { viewsById: query.data ?? new Map<string, AdminOrderView>(), isLoading: query.isLoading };
}

function useInvalidateOrders() {
  const queryClient = useQueryClient();
  return (orderId?: string, date?: string) => {
    void queryClient.invalidateQueries({ queryKey: myOrdersQueryKey });
    void queryClient.invalidateQueries({ queryKey: cartOrderQueryKey });
    void queryClient.invalidateQueries({ queryKey: ["orders", "admin"] });
    if (orderId) void queryClient.invalidateQueries({ queryKey: orderQueryKey(orderId) });
    if (date) void queryClient.invalidateQueries({ queryKey: adminOrdersForDateQueryKey(date) });
  };
}

/** מוצא את העגלה הפתוחה של הלקוח, או יוצר אחת חדשה. עמיד למרוץ כפול (double-tap) מול
 * האינדקס הייחודי החלקי `orders_one_open_cart_per_customer`. */
async function getOrCreateCartOrderId(customerId: string): Promise<string> {
  const { data: existing, error: selectError } = await supabase
    .from("orders")
    .select("id")
    .eq("status", "draft")
    .is("delivery_date", null)
    .maybeSingle();
  if (selectError) throw selectError;
  if (existing) return existing.id;

  const { data: created, error: insertError } = await supabase
    .from("orders")
    .insert({ customer_id: customerId, status: "draft", round: "morning" })
    .select("id")
    .single();
  if (!insertError) return created.id;

  if (insertError.code === "23505") {
    const { data: retry, error: retryError } = await supabase
      .from("orders")
      .select("id")
      .eq("status", "draft")
      .is("delivery_date", null)
      .single();
    if (retryError) throw retryError;
    return retry.id;
  }
  throw insertError;
}

export interface CartLineInput {
  productId: string;
  productName: string;
  sku: string | null;
  unit: Unit;
  qty: number;
  unitPrice: number;
}

/** עדכון כמות מוצר בעגלה — יוצר את העגלה אם עוד אין, מוחק שורה כש-qty=0.
 * `orderId` מפורש מעדכן את אותה טיוטה בדיוק (גם כשכבר יש לה תאריך, למשל אחרי העתקת
 * הזמנה) — בלעדיו הפונקציה מחפשת את העגלה בלי תאריך ויוצרת חדשה אם אין. */
export function useUpsertCartLine() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({
      customerId,
      line,
      orderId,
    }: {
      customerId: string;
      line: CartLineInput;
      orderId?: string | undefined;
    }) => {
      const cartId = orderId ?? (await getOrCreateCartOrderId(customerId));
      if (line.qty <= 0) {
        const { error } = await supabase
          .from("order_lines")
          .delete()
          .eq("order_id", cartId)
          .eq("product_id", line.productId);
        if (error) throw error;
        return cartId;
      }
      const { error } = await supabase.from("order_lines").upsert(
        {
          order_id: cartId,
          product_id: line.productId,
          product_name: line.productName,
          sku: line.sku,
          unit: line.unit,
          qty: line.qty,
          unit_price: line.unitPrice,
        },
        { onConflict: "order_id,product_id" },
      );
      if (error) throw error;
      return cartId;
    },
    // מזהה ההזמנה נדרש כדי לרענן גם את orderQueryKey שלה — הסיכום קורא דרכו.
    onSuccess: (cartId) => invalidate(cartId),
  });
}

/** תוצאת העתקת שורות לעגלה: מזהה העגלה, ושמות המוצרים שלא הועתקו כי כבר לא זמינים. */
export interface CopyToCartResult {
  cartId: string;
  skipped: string[];
}

/** ההודעה ללקוח על מוצרים שלא הועתקו — משותפת לשכפול מפרטי הזמנה ולהעתקה מהקטלוג. */
export function skippedCopyMessage(skipped: string[]): string {
  return `לא הועתקו מוצרים שכבר לא זמינים: ${skipped.join(", ")}`;
}

/** מפריד שורות שהמוצר שלהן נמחק מהקטלוג או סומן כלא זמין. הזמנה ישנה יכולה להכיל מוצר
 * כזה, ו-rpc_confirm_order דוחה את כל ההזמנה בגללו — לכן העתקה לא מכניסה אותו לעגלה.
 * הבדיקה מול השרת ולא מול אינדקס הקטלוג בזיכרון, שאולי עוד לא נטען. שם מוצר שהועתק בכל
 * זאת (למשל מוצר כפול שנמחק, כשהמקורי נשאר) לא מדווח כחסר. */
async function splitOrderableLines<T extends { productId: string; productName: string }>(
  lines: T[],
): Promise<{ orderable: T[]; skipped: string[] }> {
  if (lines.length === 0) return { orderable: lines, skipped: [] };
  const { data, error } = await supabase
    .from("products")
    .select("id")
    .in("id", lines.map((l) => l.productId))
    .is("deleted_at", null)
    .eq("available", true);
  if (error) throw error;
  const orderableIds = new Set((data ?? []).map((p) => p.id));
  const orderable = lines.filter((l) => orderableIds.has(l.productId));
  const copiedNames = new Set(orderable.map((l) => l.productName));
  const skipped = [
    ...new Set(
      lines
        .filter((l) => !orderableIds.has(l.productId) && !copiedNames.has(l.productName))
        .map((l) => l.productName),
    ),
  ];
  return { orderable, skipped };
}

/** מוסיף כמה שורות בבת אחת לעגלה (למשל בזרימת "העתקת הזמנה קודמת"). מוצרים שכבר לא
 * זמינים לא מועתקים, ושמותיהם מוחזרים ב-`skipped`. */
export function useAddCartLines() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({ customerId, lines: source }: { customerId: string; lines: CartLineInput[] }): Promise<CopyToCartResult> => {
      const cartId = await getOrCreateCartOrderId(customerId);
      const { orderable: lines, skipped } = await splitOrderableLines(source);
      if (lines.length === 0) return { cartId, skipped };
      const { error } = await supabase.from("order_lines").upsert(
        lines.map((line) => ({
          order_id: cartId,
          product_id: line.productId,
          product_name: line.productName,
          sku: line.sku,
          unit: line.unit,
          qty: line.qty,
          unit_price: line.unitPrice,
        })),
        { onConflict: "order_id,product_id" },
      );
      if (error) throw error;
      return { cartId, skipped };
    },
    onSuccess: () => invalidate(),
  });
}

export function useSetCartDateRound() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({
      orderId,
      date,
      round,
      branchId,
    }: {
      orderId: string;
      date: string;
      round: RoundId;
      /** null ללקוח בלי סניפים. ללקוח עם סניפים השרת דוחה אישור בלי סניף (החלטה 25). */
      branchId: string | null;
    }) => {
      const { error } = await supabase
        .from("orders")
        .update({ delivery_date: date, round, branch_id: branchId })
        .eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: () => invalidate(),
  });
}

export function useSetCartNote() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({ orderId, note }: { orderId: string; note: string }) => {
      const { error } = await supabase
        .from("orders")
        .update({ note: note || null })
        .eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: () => invalidate(),
  });
}

/** מוחק את העגלה הפתוחה (ביטול הזמנה בטיוטה). */
export function useDiscardCart() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase.from("orders").delete().eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: () => invalidate(),
  });
}

/** אישור ההזמנה — קורא ל-rpc_confirm_order (ולידציה + snapshot מחירים בשרת). מחזיר את מזהה
 * ההזמנה שבה המוצרים נמצאים: יום שכבר יש בו הזמנה מאושרת ← המוצרים נוספו אליה (החלטה 46). */
export function useConfirmOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (orderId: string): Promise<string> => {
      const { data, error } = await supabase.rpc("rpc_confirm_order", { p_order_id: orderId });
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => invalidate(),
  });
}

/** "עריכת ההזמנה" בצד הלקוח (החלטה 46): טיוטת עותק של הזמנה מאושרת, שעובדים עליה בקטלוג
 * ובסיכום כמו על הזמנה חדשה. מחזיר את מזהה העותק. */
export function useStartOrderEdit() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (orderId: string): Promise<string> => {
      const { data, error } = await supabase.rpc("rpc_customer_start_edit", { p_order_id: orderId });
      if (error) throw error;
      return data;
    },
    onSuccess: () => invalidate(),
  });
}

/** "שמירת השינויים": השרת מחיל את העותק על ההזמנה (כל הבדיקות שם) ומוחק אותו. מחזיר את מזהה
 * ההזמנה שבה המוצרים נמצאים — ההזמנה עצמה, או ההזמנה שאליה אוחדה כשהועברה ליום תפוס. */
export function useApplyOrderEdit() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (draftId: string): Promise<string> => {
      const { data, error } = await supabase.rpc("rpc_customer_apply_edit", { p_draft_id: draftId });
      if (error) throw error;
      return data.id;
    },
    onSuccess: (orderId) => invalidate(orderId),
  });
}

/** ביטול הזמנה מאושרת ע"י הלקוח — אותם תנאים כמו עריכה (נאכף בשרת). */
export function useCustomerCancelOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (order: Pick<Order, "id" | "updatedAt">) => {
      const { error } = await supabase.rpc("rpc_customer_cancel_order", {
        p_order_id: order.id,
        p_expected_updated_at: order.updatedAt,
      });
      if (error) throw error;
    },
    onSuccess: (_data, order) => invalidate(order.id),
  });
}

/** שכפול הזמנה קיימת כעגלה חדשה (ללא קשר להזמנה המקורית). מוצרים שכבר לא זמינים לא
 * מועתקים, ושמותיהם מוחזרים ב-`skipped` כדי שהלקוח יידע. */
export function useCopyOrderAsNew() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({ customerId, source }: { customerId: string; source: Order }): Promise<CopyToCartResult> => {
      const cartId = await getOrCreateCartOrderId(customerId);
      const { orderable: lines, skipped } = await splitOrderableLines(source.lines);
      if (lines.length === 0) return { cartId, skipped };
      const { error } = await supabase.from("order_lines").upsert(
        lines.map((line) => ({
          order_id: cartId,
          product_id: line.productId,
          product_name: line.productName,
          sku: line.sku,
          unit: line.unit,
          qty: line.qty,
          unit_price: line.unitPrice,
        })),
        { onConflict: "order_id,product_id" },
      );
      if (error) throw error;
      return { cartId, skipped };
    },
    onSuccess: () => invalidate(),
  });
}

/* --- admin --- */

export function useCancelOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase.from("orders").update({ status: "cancelled" }).eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: (_data, orderId) => invalidate(orderId),
  });
}

export function useRestoreOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase.from("orders").update({ status: "approved" }).eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: (_data, orderId) => invalidate(orderId),
  });
}

/** שורות בפורמט שה-RPC-ים של הניהול מקבלים. */
function toRpcLines(lines: CartLineInput[]) {
  return lines.map((line) => ({
    product_id: line.productId,
    product_name: line.productName,
    sku: line.sku,
    unit: line.unit,
    qty: line.qty,
    unit_price: line.unitPrice,
  }));
}

/** עריכת אדמין: מחליף את כל שורות ההזמנה (והערה, אם נשלחה) בקריאה אטומית אחת לשרת
 * (rpc_admin_update_order). `move` — העברה ליום/סבב/סניף אחר, ו-`mergeIntoId` — איחוד להזמנה
 * שכבר קיימת שם (החלטה 47). מחזיר את מזהה ההזמנה שבה המוצרים נמצאים בסוף. `expectedUpdatedAt` — ההזמנה כפי שהמסך ראה אותה: אם הלקוח שינה
 * אותה בינתיים (החלטה 46), השרת דוחה ולא דורס. המחירים כבר snapshot-ים סופיים. */
export function useAdminUpdateOrderLines() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({
      orderId,
      expectedUpdatedAt,
      lines,
      note,
      move,
      mergeIntoId,
    }: {
      orderId: string;
      expectedUpdatedAt: string | null;
      lines: CartLineInput[];
      note?: string | undefined;
      move?: { date: string; round: RoundId; branchId: string | null } | undefined;
      mergeIntoId?: string | undefined;
    }): Promise<string> => {
      const { data, error } = await supabase.rpc("rpc_admin_update_order", {
        p_order_id: orderId,
        ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
        p_lines: toRpcLines(lines),
        p_note: note ?? "",
        p_set_note: note !== undefined,
        ...(move
          ? {
              p_delivery_date: move.date,
              p_round: move.round,
              ...(move.branchId ? { p_branch_id: move.branchId } : {}),
            }
          : {}),
        ...(mergeIntoId ? { p_merge_into_id: mergeIntoId } : {}),
      });
      if (error) throw error;
      return data.id;
    },
    onSuccess: (_data, { orderId }) => invalidate(orderId),
  });
}

export interface AdminCreateOrderInput {
  customerId: string;
  branchId: string | null;
  date: string;
  round: RoundId;
  note?: string | undefined;
  createdBy: string;
  lines: CartLineInput[];
}

/** הזמנה חדשה/שכפול ליום שכבר יש בו הזמנה, והמנהל בחר לאחד (החלטה 47) — המוצרים וההערה נוספים
 * להזמנה הקיימת ולא נוצרת חדשה. */
export function useAdminAddToOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async ({ targetId, input }: { targetId: string; input: AdminCreateOrderInput }): Promise<string> => {
      const { data, error } = await supabase.rpc("rpc_admin_add_to_order", {
        p_target_id: targetId,
        p_customer_id: input.customerId,
        p_delivery_date: input.date,
        p_round: input.round,
        p_lines: toRpcLines(input.lines),
        p_note: input.note ?? "",
        ...(input.branchId ? { p_branch_id: input.branchId } : {}),
      });
      if (error) throw error;
      return data.id;
    },
    onSuccess: (orderId, { input }) => invalidate(orderId, input.date),
  });
}

/** יצירת הזמנה בשם לקוח מצד הניהול — ישירות `approved`, בלי RPC (הניהול לא כפוף לאכיפת
 * cutoff/חסימה/הרשאת-סבב, ראו PRD §2.2). */
export function useAdminCreateOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: async (input: AdminCreateOrderInput) => {
      const { data, error } = await supabase
        .from("orders")
        .insert({
          customer_id: input.customerId,
          branch_id: input.branchId,
          delivery_date: input.date,
          round: input.round,
          status: "approved",
          note: input.note || null,
          source: "admin",
          created_by: input.createdBy,
        })
        .select("id")
        .single();
      if (error) throw error;

      if (input.lines.length > 0) {
        const { error: linesError } = await supabase.from("order_lines").insert(
          input.lines.map((line) => ({
            order_id: data.id,
            product_id: line.productId,
            product_name: line.productName,
            sku: line.sku,
            unit: line.unit,
            qty: line.qty,
            unit_price: line.unitPrice,
          })),
        );
        if (linesError) throw linesError;
      }
      return data.id;
    },
    onSuccess: (_data, input) => invalidate(undefined, input.date),
  });
}
