-- טיוטת ניהול להזמנה בשם לקוח (PRD החלטה 34): בעל המאפייה שהתחיל הזמנה ויצא באמצע חוזר אליה
-- מכרטיס הלקוח או מדף הבית. נשמרת אוטומטית תוך כדי עבודה ונמחקת כשההזמנה נוצרת.
-- טבלה נפרדת ולא orders.status = 'draft', כי טיוטה ב-orders היא הסל של הלקוח: הלקוח רואה אותה
-- ב"פתוחות" ויכול לאשר אותה, טיוטה עם תאריך נמחקת בשעת הסגירה (job_expire_stale_drafts),
-- ולקוח עם סל פתוח היה מתנגש בה. כאן רק הניהול רואה, והיא לא נוגעת בדוחות, בתעודות או בסל.

create table admin_order_drafts (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  -- חד-פעמית או קבועה — טיוטה אחת מכל סוג ללקוח.
  kind        text not null check (kind in ('onetime', 'recurring')),
  -- מצב המסך כמו שהוא: תאריך/ימים, סבב, סניף, הערה, שם, כמויות לפי מוצר. JSON ולא עמודות —
  -- זה לא נתון עסקי עד שנוצרת ממנו הזמנה (שעוברת את כל הבדיקות הרגילות), ומוצר/סניף שכבר לא
  -- זמינים פשוט מדולגים בשחזור.
  payload     jsonb not null default '{}'::jsonb,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  unique (customer_id, kind)
);

create trigger admin_order_drafts_set_updated_at
  before update on admin_order_drafts
  for each row execute function set_updated_at();

-- RLS: ניהול בלבד, בכל פעולה. ללקוח אין שום גישה — גם לא לטיוטות על שמו.
alter table admin_order_drafts enable row level security;

create policy admin_order_drafts_admin_select on admin_order_drafts
  for select to authenticated using (fn_is_admin());
create policy admin_order_drafts_admin_insert on admin_order_drafts
  for insert to authenticated with check (fn_is_admin());
create policy admin_order_drafts_admin_update on admin_order_drafts
  for update to authenticated using (fn_is_admin()) with check (fn_is_admin());
create policy admin_order_drafts_admin_delete on admin_order_drafts
  for delete to authenticated using (fn_is_admin());
