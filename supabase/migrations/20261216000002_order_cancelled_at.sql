-- החלטה 51 (2026-12-16): מתי ההזמנה בוטלה — גם כשהמאפייה ביטלה, לסימון "בוטלה ע"י … · 16.12 · 14:05".
-- נקבע רק כאן, לפי מעבר הסטטוס: אף מסך או RPC לא כותב את העמודה, וערך שנשלח מבחוץ נדרס.
alter table orders add column cancelled_at timestamptz;

comment on column orders.cancelled_at is 'מתי ההזמנה בוטלה, ע"י הלקוח או הניהול (החלטה 51). נקבע רק בטריגר; null כשההזמנה לא מבוטלת.';

-- ביטולים קיימים: הזמנה מבוטלת לא ניתנת לעריכה, ולכן השינוי האחרון בה הוא הביטול. הטריגרים
-- כבויים לרגע כדי שההשלמה לא תשנה את `updated_at` (שמושווה למועד הפקת התעודה).
alter table orders disable trigger user;
update orders set cancelled_at = updated_at where status = 'cancelled';
alter table orders enable trigger user;

create function fn_set_order_cancelled_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status <> 'cancelled' then
    new.cancelled_at := null;
  elsif tg_op = 'UPDATE' and old.status = 'cancelled' then
    new.cancelled_at := old.cancelled_at;
  else
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function fn_set_order_cancelled_at() from public, anon, authenticated;

create trigger orders_set_cancelled_at
  before insert or update on orders
  for each row execute function fn_set_order_cancelled_at();
