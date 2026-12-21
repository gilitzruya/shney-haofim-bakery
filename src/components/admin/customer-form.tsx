import { Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/app/button";
import { FormField, TextInput } from "@/components/app/form-controls";
import type { RoundId } from "@/data/catalog";
import type { Customer } from "@/hooks/use-customers";
import { cn } from "@/lib/utils";

export interface ContactFormValue {
  /** מזהה איש קשר קיים — לא קיים עבור שורה חדשה שטרם נשמרה. */
  id?: string | undefined;
  name: string;
  phone: string;
  email: string;
  isPrimary: boolean;
  /** מצב הטוגל "יש לו גישה" בטופס — לא בהכרח תואם למצב השמור עד לשמירה. */
  requestAccess: boolean;
}

export interface BranchFormValue {
  /** מזהה סניף קיים — לא קיים עבור שורה חדשה שטרם נשמרה. */
  id?: string | undefined;
  name: string;
  address: string;
  deliveryNotes: string;
  /** מספר לקוח משלו בריווחית (החלטה 54) — ריק = התעודה על קוד הלקוח. */
  rivhitCode: string;
}

export interface CustomerFormValues {
  code: string;
  name: string;
  address: string;
  businessId: string;
  deliveryNotes: string;
  allowedRounds: RoundId[];
  contacts: ContactFormValue[];
  /** סניפים פעילים בלבד (החלטה 25) — שורה שהוסרה מושבתת בשמירה, לא נמחקת. */
  branches: BranchFormValue[];
}

function emptyContact(isPrimary: boolean): ContactFormValue {
  return { name: "", phone: "", email: "", isPrimary, requestAccess: false };
}

export function toFormValues(customer?: Customer): CustomerFormValues {
  const rounds = customer?.allowedRounds ?? [];
  return {
    code: customer?.code ?? "",
    name: customer?.name ?? "",
    address: customer?.address ?? "",
    businessId: customer?.businessId ?? "",
    deliveryNotes: customer?.deliveryNotes ?? "",
    allowedRounds: Array.from(new Set(["morning" as RoundId, ...rounds])),
    contacts:
      customer && customer.contacts.length > 0
        ? customer.contacts.map((c) => ({
            id: c.id,
            name: c.name ?? "",
            phone: c.phone ?? "",
            email: c.email ?? "",
            isPrimary: c.isPrimary,
            requestAccess: c.hasAccess,
          }))
        : [emptyContact(true)],
    branches: (customer?.branches ?? [])
      .filter((b) => b.active)
      .map((b) => ({
        id: b.id,
        name: b.name,
        address: b.address ?? "",
        deliveryNotes: b.deliveryNotes ?? "",
        rivhitCode: b.rivhitCode ?? "",
      })),
  };
}

/** אזהרה (לא חסימה) כשסניף אחר של אותו לקוח משתמש באותו מספר בריווחית — מותר (כמה סניפים על
 * מספר אחד), אבל לרוב זו טעות הקלדה (החלטה 54). כפילות מול לקוח אחר נחסמת בשרת. */
function SharedCodeWarning({ branches, index }: { branches: BranchFormValue[]; index: number }) {
  const code = branches[index]?.rivhitCode.trim() ?? "";
  if (!code) return null;
  const others = branches
    .filter((b, i) => i !== index && b.rivhitCode.trim() === code)
    .map((b) => b.name.trim() || "סניף חדש");
  if (others.length === 0) return null;
  return (
    <div className="rounded-lg bg-warning-bg px-2.5 py-1.5 text-[12px] font-semibold text-warning">
      גם {others.join(", ")} {others.length === 1 ? "משויך" : "משויכים"} למספר {code}. התעודות של כולם יצאו על
      אותו לקוח בריווחית.
    </div>
  );
}

/** טופס פרטי לקוח — עמודה אחת במובייל, שתי עמודות בדסקטופ. רשימת אנשי קשר ניתנת
 * להרחבה (החלטה 20) — כל אחד עם טוגל "יש לו גישה" משלו. רשימת סניפים (החלטה 25) — ריקה
 * ללקוח רגיל; ברגע שיש סניף, בחירת סניף בהזמנה הופכת לחובה. */
export function CustomerForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  onDelete,
  extra,
}: {
  initial: CustomerFormValues;
  submitLabel: string;
  onSubmit: (values: CustomerFormValues) => void;
  onCancel?: (() => void) | undefined;
  /** כשמסופק — מוצג כפתור "מחיקת הלקוח" (רק בעריכת לקוח קיים) */
  onDelete?: (() => void) | undefined;
  /** תוכן נוסף שמוצג לפני כפתורי השמירה (למשל מחירון מיוחד) */
  extra?: ReactNode;
}) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const toggleRound = (id: RoundId) =>
    set(
      "allowedRounds",
      values.allowedRounds.includes(id)
        ? values.allowedRounds.filter((r) => r !== id)
        : [...values.allowedRounds, id],
    );

  const setContact = (index: number, patch: Partial<ContactFormValue>) =>
    setValues((v) => ({
      ...v,
      contacts: v.contacts.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    }));

  const addContact = () => setValues((v) => ({ ...v, contacts: [...v.contacts, emptyContact(false)] }));

  const removeContact = (index: number) =>
    setValues((v) => ({ ...v, contacts: v.contacts.filter((_, i) => i !== index) }));

  const setBranch = (index: number, patch: Partial<BranchFormValue>) =>
    setValues((v) => ({
      ...v,
      branches: v.branches.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    }));

  const addBranch = () =>
    setValues((v) => ({ ...v, branches: [...v.branches, { name: "", address: "", deliveryNotes: "", rivhitCode: "" }] }));

  const removeBranch = (index: number) =>
    setValues((v) => ({ ...v, branches: v.branches.filter((_, i) => i !== index) }));

  const submit = () => {
    if (!values.code.trim()) {
      setError("יש להזין קוד לקוח");
      return;
    }
    if (!values.name.trim()) {
      setError("יש להזין שם לקוח");
      return;
    }
    const contacts = values.contacts.filter((c) => c.name.trim() || c.phone.trim() || c.email.trim());
    if (contacts.some((c) => c.requestAccess && !c.phone.trim())) {
      setError("איש קשר עם גישה לאפליקציה חייב מספר טלפון");
      return;
    }
    // שורה ריקה לגמרי (נוספה ולא מולאה) מתעלמים ממנה; שורה עם כתובת/הערה בלי שם — שגיאה.
    const branches = values.branches.filter(
      (b) => b.name.trim() || b.address.trim() || b.deliveryNotes.trim() || b.rivhitCode.trim(),
    );
    if (branches.some((b) => !b.name.trim())) {
      setError("יש להזין שם לכל סניף");
      return;
    }
    if (branches.some((b) => b.rivhitCode.trim() && !/^\d+$/.test(b.rivhitCode.trim()))) {
      setError("מספר לקוח בריווחית של סניף — ספרות בלבד");
      return;
    }
    setError(null);
    onSubmit({ ...values, code: values.code.trim(), name: values.name.trim(), contacts, branches });
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="grid gap-3.5 md:grid-cols-2">
        <FormField label="קוד לקוח">
          <TextInput
            value={values.code}
            onChange={(e) => set("code", e.target.value)}
            placeholder="לדוגמה: 1001"
            dir="ltr"
            className="text-right"
          />
        </FormField>
        <FormField label="שם הלקוח">
          <TextInput value={values.name} onChange={(e) => set("name", e.target.value)} placeholder="לדוגמה: בית קפה אלמה" />
        </FormField>
        <FormField label="כתובת לאספקה">
          <TextInput value={values.address} onChange={(e) => set("address", e.target.value)} placeholder="רחוב, מספר, עיר" />
        </FormField>
        <FormField label="ח.פ. / ע.מ.">
          <TextInput
            value={values.businessId}
            onChange={(e) => set("businessId", e.target.value)}
            inputMode="numeric"
            dir="ltr"
            className="text-right"
          />
        </FormField>
        <FormField label="הערות אספקה קבועות">
          <TextInput value={values.deliveryNotes} onChange={(e) => set("deliveryNotes", e.target.value)} />
        </FormField>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3.5">
        <div className="flex flex-col items-start gap-0.5">
          <span className="text-[15px] font-bold text-foreground">מאושר לסבב שני</span>
          <span
            className={cn(
              "text-[12px] font-semibold",
              values.allowedRounds.includes("noon") ? "text-primary" : "text-muted-foreground",
            )}
          >
            {values.allowedRounds.includes("noon") ? "מאושר" : "לא מאושר"}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              if (!values.allowedRounds.includes("noon")) toggleRound("noon");
            }}
            className={cn(
              "rounded-md px-4 py-1.5 text-[13px] font-bold transition-colors",
              values.allowedRounds.includes("noon")
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            כן
          </button>
          <button
            type="button"
            onClick={() => {
              if (values.allowedRounds.includes("noon")) toggleRound("noon");
            }}
            className={cn(
              "rounded-md px-4 py-1.5 text-[13px] font-bold transition-colors",
              !values.allowedRounds.includes("noon")
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            לא
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-foreground">אנשי קשר</span>
          <button
            type="button"
            onClick={addContact}
            className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-2.5 py-1 text-[11.5px] font-bold text-primary"
          >
            <Plus className="size-3.5" />
            הוספת איש קשר
          </button>
        </div>

        {values.contacts.map((contact, index) => (
          <div key={contact.id ?? index} className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-muted-foreground">
                {contact.isPrimary ? "איש קשר ראשי" : `איש קשר נוסף`}
              </span>
              {values.contacts.length > 1 ? (
                <button
                  type="button"
                  aria-label="הסרת איש קשר"
                  onClick={() => removeContact(index)}
                  className="text-muted-foreground"
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
            </div>
            <div className="grid gap-2.5 md:grid-cols-3">
              <FormField label="שם">
                <TextInput value={contact.name} onChange={(e) => setContact(index, { name: e.target.value })} />
              </FormField>
              <FormField label="טלפון">
                <TextInput
                  value={contact.phone}
                  onChange={(e) => setContact(index, { phone: e.target.value })}
                  inputMode="tel"
                  dir="ltr"
                  className="text-right"
                />
              </FormField>
              <FormField label="דוא״ל">
                <TextInput
                  value={contact.email}
                  onChange={(e) => setContact(index, { email: e.target.value })}
                  inputMode="email"
                  dir="ltr"
                  className="text-right"
                />
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-[12.5px] font-semibold text-foreground">
              <input
                type="checkbox"
                checked={contact.requestAccess}
                onChange={(e) => setContact(index, { requestAccess: e.target.checked })}
                className="size-4"
              />
              יש לו גישה לאפליקציה
            </label>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-foreground">סניפים</span>
          <button
            type="button"
            onClick={addBranch}
            className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-soft px-2.5 py-1 text-[11.5px] font-bold text-primary"
          >
            <Plus className="size-3.5" />
            הוספת סניף
          </button>
        </div>

        {values.branches.length === 0 ? (
          <div className="text-[12px] text-muted-foreground">
            ללקוח אין סניפים. ללקוח עם סניפים, בחירת סניף בכל הזמנה היא חובה, ושם הסניף מופיע בתעודת המשלוח.
          </div>
        ) : null}

        {values.branches.map((branch, index) => (
          <div key={branch.id ?? `new-${index}`} className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-muted-foreground">סניף</span>
              <button
                type="button"
                aria-label="הסרת סניף"
                onClick={() => removeBranch(index)}
                className="text-muted-foreground"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
            <div className="grid gap-2.5 md:grid-cols-2">
              <FormField label="שם הסניף">
                <TextInput value={branch.name} onChange={(e) => setBranch(index, { name: e.target.value })} />
              </FormField>
              <FormField label="כתובת">
                <TextInput value={branch.address} onChange={(e) => setBranch(index, { address: e.target.value })} />
              </FormField>
              <FormField label="הערות אספקה">
                <TextInput
                  value={branch.deliveryNotes}
                  onChange={(e) => setBranch(index, { deliveryNotes: e.target.value })}
                />
              </FormField>
              <FormField label="מספר לקוח בריווחית">
                <TextInput
                  value={branch.rivhitCode}
                  onChange={(e) => setBranch(index, { rivhitCode: e.target.value })}
                  inputMode="numeric"
                  dir="ltr"
                  className="text-right"
                  placeholder={values.code.trim() ? `ריק = ${values.code.trim()}` : undefined}
                />
              </FormField>
            </div>
            <SharedCodeWarning branches={values.branches} index={index} />
          </div>
        ))}
      </div>

      {extra}

      {error ? <div className="text-[12px] font-semibold text-destructive">{error}</div> : null}

      <div className="flex gap-2.5">
        <Button className="flex-1 md:flex-initial md:w-auto" onClick={submit}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="secondary" className="flex-1 md:flex-initial md:w-auto font-semibold" onClick={onCancel}>
            ביטול
          </Button>
        ) : null}
      </div>

      {onDelete ? (
        <div className="border-t border-border pt-3.5">
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-destructive"
          >
            <Trash2 className="size-3.5" />
            מחיקת הלקוח
          </button>
        </div>
      ) : null}
    </div>
  );
}
