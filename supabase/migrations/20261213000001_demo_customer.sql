-- מצב "צפייה כלקוח" (החלטה 45, סעיף 6 בבקשת השינויים של דצמבר).
--
-- לקוח הדגמה אחד וקבוע (`customers.is_demo`). בעל המאפייה נכנס אליו מהניהול כמשתמש לקוח
-- אמיתי (שורת `app_users` עם role=customer — נוצרת ע"י `enterDemoMode` בשרת, לא כאן),
-- ולכן כל כללי הלקוח חלים עליו: שעת סגירה, נעילת הזמנה מאושרת, סבבים.
--
-- ההחרגה מהדוחות נאכפת ב-RLS: **המנהל לא רואה את לקוח ההדגמה בכלל** — לא את הלקוח, לא את
-- ההזמנות, הקבועות, המחירים, אנשי הקשר, הסניפים, הטיוטות או המסמכים שלו. כך כל דוח, רשימה
-- וסטטיסטיקה בניהול — קיימים ועתידיים — מחריגים אותו בלי סינון בקוד. גם ה-edge functions של
-- התעודות (הפקה והדפסה) קוראות את ההזמנה תחת ה-JWT של הקורא, כך שהזמנת הדגמה "לא נמצאת"
-- עבורן ולא יכולה להגיע לריווחית.
--
-- התהליכים האוטומטיים (מימוש הזמנה קבועה בשעת הסגירה, סגירת הזמנות שעברו) רצים על לקוח
-- ההדגמה כמו על כל לקוח — שבעל המאפייה יראה בדיוק מה שלקוח רואה. ההזמנות שנוצרות מוסתרות
-- מהמנהל באותה RLS. ניקוי: `rpc_reset_demo` (כפתור "איפוס הדגמה" בפס ההדגמה).

alter table customers add column is_demo boolean not null default false;

-- לקוח הדגמה אחד בלבד — `fn_demo_customer_id` מחזירה אותו.
create unique index customers_single_demo on customers (is_demo) where is_demo;

-- `is_demo` נקבע רק במיגרציה. אחרת מנהל שמסמן לקוח אמיתי כהדגמה היה מעלים אותו מכל הדוחות
-- (ובדיקת WITH CHECK לא רואה את הערך החדש דרך פונקציה). טריגר חוסם גם את service_role.
create or replace function fn_lock_is_demo()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.is_demo is distinct from old.is_demo then
    raise exception 'לא ניתן לשנות את סימון לקוח ההדגמה';
  end if;
  return new;
end;
$$;

create trigger customers_lock_is_demo
  before update of is_demo on customers
  for each row execute function fn_lock_is_demo();

insert into customers (code, name, allowed_rounds, is_demo)
values ('DEMO', 'לקוח הדגמה', '{morning,noon}', true);

-- security definer: נקראת מתוך מדיניות על `customers` עצמה, בלי רקורסיה של RLS.
create or replace function fn_demo_customer_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from customers where is_demo;
$$;

revoke execute on function fn_demo_customer_id() from public, anon;
grant execute on function fn_demo_customer_id() to authenticated;

-- ===================================================================================
-- RLS: בכל מקום שהמנהל קיבל `fn_is_admin()` — עכשיו `fn_is_admin()` רק כשהשורה לא שייכת
-- ללקוח ההדגמה. שתי הפונקציות עטופות ב-(select ...) כדי שירוצו פעם אחת לשאילתה (initplan),
-- לא פעם לשורה. `x is distinct from` ולא `<>` — כדי ששורת `app_users` של מנהל
-- (customer_id = null) תישאר גלויה.
-- ===================================================================================

-- customers
drop policy customers_select_own on customers;
create policy customers_select_own on customers for select to authenticated
  using (id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and id is distinct from (select fn_demo_customer_id())));

drop policy customers_admin_update on customers;
create policy customers_admin_update on customers for update to authenticated
  using ((select fn_is_admin()) and id is distinct from (select fn_demo_customer_id()))
  with check ((select fn_is_admin()) and id is distinct from (select fn_demo_customer_id()));

drop policy customers_admin_delete on customers;
create policy customers_admin_delete on customers for delete to authenticated
  using ((select fn_is_admin()) and id is distinct from (select fn_demo_customer_id()));

drop policy customers_admin_write on customers;
create policy customers_admin_write on customers for insert to authenticated
  with check ((select fn_is_admin()) and not is_demo);

-- customer_branches / customer_contacts / customer_prices / admin_order_drafts — אותה תבנית
drop policy customer_branches_select_own on customer_branches;
create policy customer_branches_select_own on customer_branches for select to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));
drop policy customer_branches_admin_write on customer_branches;
create policy customer_branches_admin_write on customer_branches for insert to authenticated
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy customer_branches_admin_update on customer_branches;
create policy customer_branches_admin_update on customer_branches for update to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()))
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy customer_branches_admin_delete on customer_branches;
create policy customer_branches_admin_delete on customer_branches for delete to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));

drop policy customer_contacts_select_own on customer_contacts;
create policy customer_contacts_select_own on customer_contacts for select to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));
drop policy customer_contacts_admin_write on customer_contacts;
create policy customer_contacts_admin_write on customer_contacts for insert to authenticated
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy customer_contacts_admin_update on customer_contacts;
create policy customer_contacts_admin_update on customer_contacts for update to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()))
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy customer_contacts_admin_delete on customer_contacts;
create policy customer_contacts_admin_delete on customer_contacts for delete to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));

drop policy customer_prices_select_own on customer_prices;
create policy customer_prices_select_own on customer_prices for select to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));
drop policy customer_prices_admin_write on customer_prices;
create policy customer_prices_admin_write on customer_prices for insert to authenticated
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy customer_prices_admin_update on customer_prices;
create policy customer_prices_admin_update on customer_prices for update to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()))
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy customer_prices_admin_delete on customer_prices;
create policy customer_prices_admin_delete on customer_prices for delete to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));

drop policy admin_order_drafts_admin_select on admin_order_drafts;
create policy admin_order_drafts_admin_select on admin_order_drafts for select to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy admin_order_drafts_admin_insert on admin_order_drafts;
create policy admin_order_drafts_admin_insert on admin_order_drafts for insert to authenticated
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy admin_order_drafts_admin_update on admin_order_drafts;
create policy admin_order_drafts_admin_update on admin_order_drafts for update to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()))
  with check ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));
drop policy admin_order_drafts_admin_delete on admin_order_drafts;
create policy admin_order_drafts_admin_delete on admin_order_drafts for delete to authenticated
  using ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id()));

-- app_users — המנהל לא רואה את משתמש ההדגמה (רשימות "יש גישה לאפליקציה")
drop policy app_users_select on app_users;
create policy app_users_select on app_users for select to authenticated
  using (user_id = (select auth.uid())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));

-- orders — צד הלקוח ללא שינוי
drop policy orders_select on orders;
create policy orders_select on orders for select to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));

drop policy orders_insert on orders;
create policy orders_insert on orders for insert to authenticated
  with check ((customer_id = (select fn_current_customer_id()) and status = 'draft')
              or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));

drop policy orders_update on orders;
create policy orders_update on orders for update to authenticated
  using ((customer_id = (select fn_current_customer_id()) and status = 'draft')
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())
             and status <> 'completed'))
  with check ((customer_id = (select fn_current_customer_id()) and status = 'draft')
              or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));

drop policy orders_delete on orders;
create policy orders_delete on orders for delete to authenticated
  using ((customer_id = (select fn_current_customer_id()) and status = 'draft')
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())
             and status <> 'completed'));

-- order_lines — דרך ההזמנה
drop policy order_lines_select on order_lines;
create policy order_lines_select on order_lines for select to authenticated
  using (exists (
    select 1 from orders o
    where o.id = order_lines.order_id
      and (o.customer_id = (select fn_current_customer_id())
           or ((select fn_is_admin()) and o.customer_id is distinct from (select fn_demo_customer_id())))
  ));

drop policy order_lines_insert on order_lines;
create policy order_lines_insert on order_lines for insert to authenticated
  with check (exists (
    select 1 from orders o
    where o.id = order_lines.order_id
      and ((o.customer_id = (select fn_current_customer_id()) and o.status = 'draft')
           or ((select fn_is_admin()) and o.customer_id is distinct from (select fn_demo_customer_id())))
  ));

drop policy order_lines_update on order_lines;
create policy order_lines_update on order_lines for update to authenticated
  using (exists (
    select 1 from orders o
    where o.id = order_lines.order_id
      and ((o.customer_id = (select fn_current_customer_id()) and o.status = 'draft')
           or ((select fn_is_admin()) and o.customer_id is distinct from (select fn_demo_customer_id())
               and o.status <> 'completed'))
  ))
  with check (exists (
    select 1 from orders o
    where o.id = order_lines.order_id
      and ((o.customer_id = (select fn_current_customer_id()) and o.status = 'draft')
           or ((select fn_is_admin()) and o.customer_id is distinct from (select fn_demo_customer_id())))
  ));

drop policy order_lines_delete on order_lines;
create policy order_lines_delete on order_lines for delete to authenticated
  using (exists (
    select 1 from orders o
    where o.id = order_lines.order_id
      and ((o.customer_id = (select fn_current_customer_id()) and o.status = 'draft')
           or ((select fn_is_admin()) and o.customer_id is distinct from (select fn_demo_customer_id())
               and o.status <> 'completed'))
  ));

-- recurring_orders / recurring_order_lines
drop policy recurring_orders_select on recurring_orders;
create policy recurring_orders_select on recurring_orders for select to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));
drop policy recurring_orders_insert on recurring_orders;
create policy recurring_orders_insert on recurring_orders for insert to authenticated
  with check (customer_id = (select fn_current_customer_id())
              or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));
drop policy recurring_orders_update on recurring_orders;
create policy recurring_orders_update on recurring_orders for update to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())))
  with check (customer_id = (select fn_current_customer_id())
              or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));
drop policy recurring_orders_delete on recurring_orders;
create policy recurring_orders_delete on recurring_orders for delete to authenticated
  using (customer_id = (select fn_current_customer_id())
         or ((select fn_is_admin()) and customer_id is distinct from (select fn_demo_customer_id())));

drop policy recurring_order_lines_select on recurring_order_lines;
create policy recurring_order_lines_select on recurring_order_lines for select to authenticated
  using (exists (
    select 1 from recurring_orders r
    where r.id = recurring_order_lines.recurring_id
      and (r.customer_id = (select fn_current_customer_id())
           or ((select fn_is_admin()) and r.customer_id is distinct from (select fn_demo_customer_id())))
  ));
drop policy recurring_order_lines_insert on recurring_order_lines;
create policy recurring_order_lines_insert on recurring_order_lines for insert to authenticated
  with check (exists (
    select 1 from recurring_orders r
    where r.id = recurring_order_lines.recurring_id
      and (r.customer_id = (select fn_current_customer_id())
           or ((select fn_is_admin()) and r.customer_id is distinct from (select fn_demo_customer_id())))
  ));
drop policy recurring_order_lines_update on recurring_order_lines;
create policy recurring_order_lines_update on recurring_order_lines for update to authenticated
  using (exists (
    select 1 from recurring_orders r
    where r.id = recurring_order_lines.recurring_id
      and (r.customer_id = (select fn_current_customer_id())
           or ((select fn_is_admin()) and r.customer_id is distinct from (select fn_demo_customer_id())))
  ))
  with check (exists (
    select 1 from recurring_orders r
    where r.id = recurring_order_lines.recurring_id
      and (r.customer_id = (select fn_current_customer_id())
           or ((select fn_is_admin()) and r.customer_id is distinct from (select fn_demo_customer_id())))
  ));
drop policy recurring_order_lines_delete on recurring_order_lines;
create policy recurring_order_lines_delete on recurring_order_lines for delete to authenticated
  using (exists (
    select 1 from recurring_orders r
    where r.id = recurring_order_lines.recurring_id
      and (r.customer_id = (select fn_current_customer_id())
           or ((select fn_is_admin()) and r.customer_id is distinct from (select fn_demo_customer_id())))
  ));

-- documents — מסמך של הזמנת הדגמה לא אמור להיווצר בכלל (ה-edge function לא מוצאת את
-- ההזמנה), וגם אם ייווצר — לא יופיע ביומן המסמכים.
drop policy documents_admin_only on documents;
create policy documents_admin_only on documents for all to authenticated
  using ((select fn_is_admin()) and exists (
    select 1 from orders o
    where o.id = documents.order_id and o.customer_id is distinct from (select fn_demo_customer_id())
  ))
  with check ((select fn_is_admin()) and exists (
    select 1 from orders o
    where o.id = documents.order_id and o.customer_id is distinct from (select fn_demo_customer_id())
  ));

-- ===================================================================================
-- RPC עם security definer עוקפות RLS — לכן בודקות את לקוח ההדגמה במפורש בנתיב המנהל.
-- ===================================================================================

create or replace function rpc_confirm_order(p_order_id uuid)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order       orders%rowtype;
  v_customer    customers%rowtype;
  v_is_admin    boolean := fn_is_admin();
  v_unavailable text;
  v_result      orders%rowtype;
begin
  select * into v_order from orders where id = p_order_id;
  if not found then
    raise exception 'הזמנה לא נמצאה';
  end if;

  -- הזמנת הדגמה "לא קיימת" עבור המנהל, כמו ב-RLS (החלטה 45).
  if v_is_admin and v_order.customer_id is not distinct from fn_demo_customer_id() then
    raise exception 'הזמנה לא נמצאה';
  end if;

  if not v_is_admin and v_order.customer_id <> fn_current_customer_id() then
    raise exception 'אין הרשאה להזמנה זו';
  end if;

  if v_order.status <> 'draft' then
    raise exception 'ההזמנה כבר אינה טיוטה';
  end if;

  if not exists (select 1 from order_lines where order_id = p_order_id) then
    raise exception 'לא ניתן לאשר הזמנה ריקה';
  end if;

  -- Belt-and-suspenders: the customer path below already implies this via the cutoff
  -- check, but an admin-initiated confirm has no other gate before the final update,
  -- which would otherwise hit orders_delivery_date_required_unless_draft with an opaque
  -- constraint-violation error instead of a clear one.
  if v_order.delivery_date is null then
    raise exception 'לא נבחר תאריך אספקה';
  end if;

  select * into v_customer from customers where id = v_order.customer_id;

  -- Cutoff/blocked/round-permission gate the customer's own confirmation only (PRD
  -- §2.2: "לא משפיע... על צד הניהול") — admin can act at any time up to completed via
  -- the existing RLS admin policies, and doesn't create orders through this RPC at all.
  if not v_is_admin then
    if v_customer.blocked then
      raise exception 'הלקוח חסום — לא ניתן לאשר הזמנות חדשות';
    end if;
    if not (v_order.round = any(v_customer.allowed_rounds)) then
      raise exception 'הלקוח לא מורשה לסבב זה';
    end if;
    if v_order.delivery_date is null
       or fn_cutoff_at(v_order.delivery_date) is null
       or now() >= fn_cutoff_at(v_order.delivery_date) then
      raise exception 'מועד הסגירה להזמנות ליום זה כבר חלף';
    end if;
  end if;

  -- Availability check across every line — reject the whole confirm (don't silently
  -- drop lines) so the customer sees exactly what changed and can fix it themselves.
  select string_agg(p.name, ', ') into v_unavailable
  from order_lines ol
  join products p on p.id = ol.product_id
  where ol.order_id = p_order_id
    and (p.deleted_at is not null or not p.available);
  if v_unavailable is not null then
    raise exception 'המוצרים הבאים כבר לא זמינים: %', v_unavailable;
  end if;

  -- Authoritative price snapshot: recompute every line from the current catalog +
  -- customer price list now, overwriting whatever the client wrote while the row was
  -- still a freely-editable draft (RLS lets the customer write any unit_price there).
  update order_lines ol
  set product_name = p.name,
      sku          = p.sku,
      unit         = p.unit,
      unit_price   = coalesce(cp.price, p.price)
  from products p
  left join customer_prices cp
    on cp.product_id = p.id and cp.customer_id = v_order.customer_id
  where ol.order_id = p_order_id and ol.product_id = p.id;

  update orders
  set status = 'approved', updated_at = now()
  where id = p_order_id and status = 'draft'
  returning * into v_result;

  if not found then
    raise exception 'ההזמנה כבר אינה טיוטה';
  end if;

  return v_result;
end;
$$;

create or replace function rpc_materialize_recurring_occurrence(p_recurring_id uuid, p_date date, p_patch jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if not fn_is_admin() then
    raise exception 'רק הניהול יכול לממש הזמנה קבועה';
  end if;
  -- הקבועה של לקוח ההדגמה "לא קיימת" עבור המנהל (החלטה 45). שעת הסגירה עדיין מממשת אותה
  -- דרך job_close_upcoming_recurring, שקוראת ישירות לפונקציה הפנימית.
  if exists (
    select 1 from recurring_orders
    where id = p_recurring_id and customer_id is not distinct from fn_demo_customer_id()
  ) then
    raise exception 'הזמנה קבועה לא נמצאה';
  end if;
  return fn_materialize_recurring_occurrence_internal(p_recurring_id, p_date, p_patch);
end;
$$;

-- "איפוס הדגמה": מוחק את כל ההזמנות והקבועות של לקוח ההדגמה. רק משתמש ההדגמה עצמו יכול
-- לקרוא לה — לא מנהל ולא לקוח אמיתי — כך שאין דרך למחוק בה נתונים אמיתיים.
create or replace function rpc_reset_demo()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid := fn_current_customer_id();
begin
  if v_customer is null or v_customer is distinct from fn_demo_customer_id() then
    raise exception 'פעולה זו זמינה רק במצב הדגמה';
  end if;

  delete from documents where order_id in (select id from orders where customer_id = v_customer);
  delete from orders where customer_id = v_customer;        -- order_lines נמחקות ב-cascade
  delete from recurring_orders where customer_id = v_customer; -- recurring_order_lines ב-cascade
end;
$$;

revoke execute on function rpc_reset_demo() from public, anon;
grant execute on function rpc_reset_demo() to authenticated;
