import { Link } from "@tanstack/react-router";
import { ChevronDown, Copy, Phone } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { waPhone } from "@/components/admin/customer-invite-modal";
import { Button } from "@/components/app/button";
import { TextArea } from "@/components/app/form-controls";
import { Modal } from "@/components/app/modal";
import { Chip } from "@/components/app/status-chip";
import { WhatsAppIcon } from "@/components/app/whatsapp-icon";
import { useCustomers, type CustomerContact } from "@/hooks/use-customers";
import { useCustomerIdsOrderedOn, type AdminOrderView } from "@/hooks/use-orders";
import {
  buildNotOrdered,
  isUsualEntry,
  reachableContacts,
  reminderMessage,
  sameWeekdayHistoryDates,
  USUAL_WEEKS_BACK,
  type NotOrderedEntry,
} from "@/lib/admin/not-ordered";
import { cutoffFor, israelNow } from "@/lib/cutoff";
import { formatPhone, formatShortDateNumeric, formatWeekday } from "@/lib/format";
import { cn } from "@/lib/utils";

/** כמה שורות מוצגות לפני "לכל הרשימה". */
const COLLAPSED_ROWS = 5;

type Filter = "usual" | "all";
type ContactAction = { entry: NotOrderedEntry; kind: "call" | "whatsapp" };

/** טלפון לתצוגה: E.164 (‎+972…) ← "050-123-4567". */
function displayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return formatPhone(digits.startsWith("972") ? `0${digits.slice(3)}` : digits);
}

/** "הסגירה בעוד 2:05 שעות" / "בעוד 40 דקות" / "ההזמנות נסגרו" — לפי שעון השרת. */
function cutoffLabel(date: string, now: Date): { text: string; passed: boolean } {
  const minutes = Math.floor((cutoffFor(date).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return { text: "ההזמנות נסגרו", passed: true };
  if (minutes < 60) return { text: `הסגירה בעוד ${minutes} דקות`, passed: false };
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, "0");
  if (h >= 48) return { text: `הסגירה בעוד ${Math.floor(h / 24)} ימים`, passed: false };
  return { text: `הסגירה בעוד ${h}:${m} שעות`, passed: false };
}

/**
 * לקוחות שעוד לא הזמינו ליום העסקים הבא (החלטה 43), בדף הבית של הניהול. מתעדכן לבד: הזמנה
 * חדשה מגיעה ב-Realtime (`useOrdersRealtime` מרענן את כל המפתחות תחת "orders"), והלקוח יוצא
 * מהרשימה. לכל לקוח — חיוג ותזכורת בוואטסאפ; כשיש כמה אנשי קשר, בוחרים למי.
 */
export function NotOrderedCard({
  date,
  dayViews,
  draftViews,
  hydrated,
}: {
  date: string;
  dayViews: AdminOrderView[];
  draftViews: AdminOrderView[];
  hydrated: boolean;
}) {
  const { customers, isLoading: loadingCustomers } = useCustomers();
  const historyDates = useMemo(() => sameWeekdayHistoryDates(date), [date]);
  const { customerIds: historyCustomerIds, isLoading: loadingHistory } =
    useCustomerIdsOrderedOn(historyDates);
  const ready = hydrated && !loadingCustomers && !loadingHistory;

  const entries = useMemo(
    () => buildNotOrdered({ customers, dayViews, historyCustomerIds, draftViews, date }),
    [customers, dayViews, historyCustomerIds, draftViews, date],
  );
  const usualEntries = useMemo(() => entries.filter(isUsualEntry), [entries]);

  const [filter, setFilter] = useState<Filter>("usual");
  const [expanded, setExpanded] = useState(false);
  const shown = filter === "usual" ? usualEntries : entries;
  const visible = expanded ? shown : shown.slice(0, COLLAPSED_ROWS);

  // הספירה לאחור לסגירה מתקדמת בלי קריאת רשת — לפי שעון השרת, פעם בדקה.
  const [now, setNow] = useState(() => israelNow());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(israelNow()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const cutoff = cutoffLabel(date, now);

  const [action, setAction] = useState<ContactAction | null>(null);

  return (
    <div className="mt-3 rounded-[22px] border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold text-primary">עוד לא הזמינו</h2>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            ל{formatWeekday(date)} {formatShortDateNumeric(date)} ·{" "}
            <span
              className={cn(cutoff.passed ? "text-destructive" : "font-semibold text-foreground")}
            >
              {cutoff.text}
            </span>
          </div>
        </div>
        {ready ? (
          <span className="shrink-0 rounded-full bg-destructive-bg px-2.5 py-[3px] text-[11px] font-bold text-destructive tabular-nums">
            {shown.length}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex gap-2">
        <FilterChip active={filter === "usual"} onClick={() => setFilter("usual")}>
          מזמינים בדרך כלל ביום הזה{ready ? ` (${usualEntries.length})` : ""}
        </FilterChip>
        <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
          כל הלקוחות{ready ? ` (${entries.length})` : ""}
        </FilterChip>
      </div>

      <div className="mt-2">
        {!ready ? (
          <div className="py-3 text-center text-[12.5px] text-muted-foreground">טוען…</div>
        ) : shown.length === 0 ? (
          <div className="py-3 text-center text-[12.5px] text-muted-foreground">
            {filter === "usual" ? "כל הלקוחות הקבועים של היום כבר הזמינו" : "כל הלקוחות כבר הזמינו"}
          </div>
        ) : (
          visible.map((entry) => (
            <NotOrderedRow
              key={entry.customer.id}
              entry={entry}
              onAction={(kind) => setAction({ entry, kind })}
            />
          ))
        )}
      </div>

      {ready && shown.length > COLLAPSED_ROWS ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 flex w-full items-center justify-center gap-1.5 py-1 text-[12.5px] font-bold text-primary"
        >
          {expanded ? "הצגה מצומצמת" : `לכל הרשימה (${shown.length})`}
          <ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      ) : null}

      <ContactActionModal
        action={action}
        date={date}
        cutoffPassed={cutoff.passed}
        onClose={() => setAction(null)}
      />
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[11.5px] font-bold transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

function NotOrderedRow({
  entry,
  onAction,
}: {
  entry: NotOrderedEntry;
  onAction: (kind: ContactAction["kind"]) => void;
}) {
  const { customer, usualCount, hasOpenDraft } = entry;
  const contacts = reachableContacts(customer);
  const single = contacts.length === 1 ? contacts[0] : undefined;
  const iconButton =
    "flex size-9 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary-soft text-primary";

  return (
    <div className="flex items-center gap-2 border-b border-dashed border-border py-2.5 last:border-b-0">
      <Link
        to="/admin/customers/$customerId"
        params={{ customerId: customer.id }}
        className="flex min-w-0 flex-1 flex-col gap-0.5 no-underline"
      >
        <span className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-semibold text-foreground">
            {customer.name}
          </span>
          {hasOpenDraft ? <Chip tone="error">סל פתוח שלא נשלח</Chip> : null}
        </span>
        <span className="text-[11px] text-muted-foreground">
          {customer.code ? `${customer.code} · ` : ""}
          {usualCount > 0
            ? `הזמין ${usualCount} מתוך ${USUAL_WEEKS_BACK} השבועות האחרונים`
            : "לא הזמין ביום הזה לאחרונה"}
          {contacts.length === 0 ? " · אין טלפון" : ""}
        </span>
      </Link>
      {contacts.length > 0 ? (
        <>
          {single?.phone ? (
            <a
              href={`tel:${single.phone}`}
              aria-label={`חיוג ל${customer.name}`}
              className={iconButton}
            >
              <Phone className="size-4" />
            </a>
          ) : (
            <button
              type="button"
              aria-label={`חיוג ל${customer.name}`}
              onClick={() => onAction("call")}
              className={iconButton}
            >
              <Phone className="size-4" />
            </button>
          )}
          <button
            type="button"
            aria-label={`תזכורת בוואטסאפ ל${customer.name}`}
            onClick={() => onAction("whatsapp")}
            // הלוגו הרשמי בצבעים המקוריים — כמו שאר כפתורי הוואטסאפ באפליקציה.
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition-colors hover:bg-[#1ebe57]"
          >
            <WhatsAppIcon className="size-[22px]" />
          </button>
        </>
      ) : null}
    </div>
  );
}

/** חיוג (כשיש כמה אנשי קשר) או תזכורת בוואטסאפ: בוחרים איש קשר, ובוואטסאפ גם עורכים את ההודעה. */
function ContactActionModal({
  action,
  date,
  cutoffPassed,
  onClose,
}: {
  action: ContactAction | null;
  date: string;
  cutoffPassed: boolean;
  onClose: () => void;
}) {
  const contacts = action ? reachableContacts(action.entry.customer) : [];
  const [contactId, setContactId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const contact = contacts.find((c) => c.id === contactId) ?? contacts[0];

  const customerName = action?.entry.customer.name ?? "";
  const greetingFor = (c: CustomerContact | undefined) => c?.name?.trim() || customerName;

  // פתיחת החלון (או מעבר ללקוח אחר) מאפסת את הבחירה ואת ההודעה.
  useEffect(() => {
    if (!action) return;
    const first = reachableContacts(action.entry.customer)[0];
    setContactId(first?.id ?? null);
    setMessage(
      reminderMessage({
        name: first?.name?.trim() || action.entry.customer.name,
        date,
        cutoffPassed,
        appUrl: window.location.origin,
      }),
    );
  }, [action, date, cutoffPassed]);

  const pickContact = (c: CustomerContact) => {
    setContactId(c.id);
    // מחליפים רק את שורת הפתיחה, כדי לא למחוק עריכה של שאר ההודעה.
    const [, ...rest] = message.split("\n");
    setMessage([`שלום ${greetingFor(c)},`, ...rest].join("\n"));
  };

  if (!action) return null;

  if (action.kind === "call") {
    return (
      <Modal open title={`חיוג ל${customerName}`} description="למי להתקשר?" onClose={onClose}>
        <div className="flex flex-col">
          {contacts.map((c) => (
            <a
              key={c.id}
              href={`tel:${c.phone ?? ""}`}
              onClick={onClose}
              className="flex items-center gap-2 border-b border-dashed border-border py-2.5 no-underline last:border-b-0"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold text-foreground">
                  {c.name?.trim() || customerName}
                  {c.isPrimary ? (
                    <span className="text-[11px] font-normal text-muted-foreground"> · ראשי</span>
                  ) : null}
                </span>
                <span className="block text-[12px] text-muted-foreground tabular-nums" dir="ltr">
                  {displayPhone(c.phone ?? "")}
                </span>
              </span>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Phone className="size-4" />
              </span>
            </a>
          ))}
        </div>
      </Modal>
    );
  }

  const send = () => {
    const to = contact?.phone ? waPhone(contact.phone) : "";
    if (to.length < 9) {
      toast.error("מספר הטלפון של איש הקשר חסר או שגוי");
      return;
    }
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
    toast.success("ההודעה נפתחה בוואטסאפ לשליחה");
    onClose();
  };

  const copy = () => {
    void navigator.clipboard?.writeText(message).then(
      () => toast.success("ההודעה הועתקה"),
      () => toast.error("ההעתקה נכשלה"),
    );
  };

  return (
    <Modal open title={`תזכורת ל${customerName}`} xClose onClose={onClose}>
      <div className="flex flex-col gap-3">
        {contacts.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-semibold text-foreground">למי לשלוח?</span>
            {contacts.map((c) => (
              <label
                key={c.id}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2",
                  c.id === contact?.id ? "border-primary bg-primary-soft" : "border-border",
                )}
              >
                <input
                  type="radio"
                  name="reminder-contact"
                  checked={c.id === contact?.id}
                  onChange={() => pickContact(c)}
                  className="accent-primary"
                />
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">
                  {c.name?.trim() || customerName}
                </span>
                <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums" dir="ltr">
                  {displayPhone(c.phone ?? "")}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <div className="text-[12.5px] text-muted-foreground">
            אל {greetingFor(contact)} ·{" "}
            <span dir="ltr" className="tabular-nums">
              {displayPhone(contact?.phone ?? "")}
            </span>
          </div>
        )}

        <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-foreground">
          תוכן ההודעה
          <TextArea value={message} onChange={(e) => setMessage(e.target.value)} rows={7} />
        </label>

        <div className="flex gap-2.5">
          <Button variant="secondary" className="flex-1 font-semibold py-2.5" onClick={copy}>
            <Copy className="size-4" />
            העתקה
          </Button>
          <Button
            className="flex-1 gap-2 bg-[#25D366] hover:bg-[#1ebe57] text-white py-2.5"
            onClick={send}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/20">
              <WhatsAppIcon className="size-5" />
            </span>
            שליחה
          </Button>
        </div>
      </div>
    </Modal>
  );
}
