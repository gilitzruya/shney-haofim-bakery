-- החלטה 46 (2026-12-14): הלקוח עורך ומבטל הזמנה מאושרת עד שעת הסגירה או עד הפקת תעודת משלוח,
-- ולא יכול ליצור שתי הזמנות לאותו לקוח+תאריך+סבב+סניף — הזמנה חדשה (או הזמנה שהועברה) ליום
-- תפוס מתאחדת עם ההזמנה הקיימת. הכול נאכף כאן: ה-RLS לא נפתחת, הלקוח משנה הזמנה מאושרת רק
-- דרך ה-RPC-ים, שנועלים את שורת ההזמנה ובודקים `updated_at` (שמירה במקביל לא דורסת בשקט).
-- בנוסף: הפקת תעודה רושמת `pending` *לפני* הפנייה לריווחית (נועל את ההזמנה ללקוח), ועריכת
-- הניהול עוברת ל-RPC אטומי במקום מחיקה+הכנסה בשתי קריאות.

alter table orders
  add column customer_edited_at    timestamptz,
  add column cancelled_by_customer boolean not null default false,
  add column merged_into_order_id  uuid references orders(id);

comment on column orders.customer_edited_at is 'הלקוח שינה/ביטל/איחד אליה אחרי האישור (החלטה 46). נקבע רק ב-RPC של הלקוח.';
comment on column orders.cancelled_by_customer is 'בוטלה ע"י הלקוח (החלטה 46). מתאפס כשהניהול משחזר.';
comment on column orders.merged_into_order_id is 'הלקוח העביר אותה ליום שכבר הייתה בו הזמנה — המוצרים עברו לזו (החלטה 46).';

-- עריכה ע"י הלקוח נעשית על טיוטת עותק של ההזמנה (אותם מסכי קטלוג וסיכום של הזמנה חדשה), וה-RPC
-- מחיל אותה על ההזמנה המקורית בשמירה. לטיוטת עותק יש תאריך, ולכן היא לא "העגלה" של הלקוח, והיא
-- פגה לבד בשעת הסגירה (job_expire_stale_drafts) כמו כל טיוטה עם תאריך.
alter table orders
  add column edit_of_order_id uuid references orders(id) on delete cascade;

comment on column orders.edit_of_order_id is 'טיוטת עותק לעריכת הזמנה מאושרת ע"י הלקוח (החלטה 46). נקבע רק ב-rpc_customer_start_edit.';

-- סדר הפיד "הזמנות אחרונות" בניהול: הזמנה שהלקוח שינה עולה לראש (PostgREST לא ממיין לפי ביטוי).
alter table orders
  add column feed_at timestamptz generated always as (greatest(created_at, customer_edited_at)) stored;

create index orders_feed_at_idx on orders (feed_at desc);

-- שלוש העמודות נקבעות רק מתוך ה-RPC-ים של הלקוח (דגל טרנזקציה). כתיבה ישירה — גם של לקוח על
-- הטיוטה שלו וגם של הניהול — נשארת בלי השפעה, כך שהתג "עודכנה ע"י הלקוח" אמין.
create or replace function fn_guard_customer_edit_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(current_setting('app.customer_order_rpc', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.customer_edited_at := null;
    new.cancelled_by_customer := false;
    new.merged_into_order_id := null;
    new.edit_of_order_id := null;
  else
    new.customer_edited_at := old.customer_edited_at;
    new.cancelled_by_customer := old.cancelled_by_customer;
    new.merged_into_order_id := old.merged_into_order_id;
    new.edit_of_order_id := old.edit_of_order_id;
    -- שחזור ע"י הניהול: ההזמנה חיה שוב, כבר לא "בוטלה ע"י הלקוח" / "אוחדה".
    if old.status = 'cancelled' and new.status <> 'cancelled' then
      new.cancelled_by_customer := false;
      new.merged_into_order_id := null;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function fn_guard_customer_edit_columns() from public, anon, authenticated;

create trigger orders_guard_customer_edit_columns
  before insert or update on orders
  for each row execute function fn_guard_customer_edit_columns();

-- ---------------------------------------------------------------------------------------------
-- למה ההזמנה סגורה לשינוי ע"י הלקוח — null = פתוחה. מקור אמת אחד ל-RPC-ים ולתצוגה.
-- 'document': תעודת משלוח הופקה, או בהפקה עכשיו (`pending` מ-5 הדקות האחרונות; `pending` ישן
-- יותר = הפקה שנתקעה, ואפשר להפיק מחדש — לא נועל). תעודה בשגיאה לא נועלת.
create or replace function fn_order_customer_lock(p_order orders)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_order.status <> 'approved' then 'status'
    when p_order.delivery_date is null
      or fn_cutoff_at(p_order.delivery_date) is null
      or now() >= fn_cutoff_at(p_order.delivery_date) then 'cutoff'
    when exists (
      select 1 from documents d
      where d.order_id = p_order.id
        and d.type = 'delivery_note'
        and (d.status = 'issued' or (d.status = 'pending' and d.created_at > now() - interval '5 minutes'))
    ) then 'document'
    when (select c.blocked from customers c where c.id = p_order.customer_id) then 'blocked'
    else null
  end;
$$;

revoke execute on function fn_order_customer_lock(orders) from public, anon, authenticated;

-- אותו דבר כשדה מחושב ב-PostgREST (`select=*,customer_edit_lock`) — הלקוח לא קורא את `documents`
-- (מנהל בלבד), ולכן בלי זה מסך פרטי ההזמנה לא יכול לדעת שהופקה תעודה. מחזיר ערך רק להזמנה של
-- הקורא עצמו (או למנהל, לא הדגמה): הפונקציה מקבלת שורה שלמה, ובלי הבדיקה אפשר היה לשלוח שורה
-- מפוברקת עם מזהה של הזמנה של לקוח אחר.
create or replace function customer_edit_lock(orders)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select fn_order_customer_lock(o)
  from orders o
  where o.id = $1.id
    and (o.customer_id = fn_current_customer_id()
         or (fn_is_admin() and o.customer_id is distinct from fn_demo_customer_id()));
$$;

revoke execute on function customer_edit_lock(orders) from public, anon;
grant execute on function customer_edit_lock(orders) to authenticated;

create or replace function fn_raise_customer_lock(p_reason text, p_order_number bigint)
returns void
language plpgsql
set search_path = public
as $$
begin
  case p_reason
    when 'status'   then raise exception 'ההזמנה כבר אינה פתוחה לשינוי';
    when 'cutoff'   then raise exception 'שעת הסגירה להזמנות ליום זה כבר עברה — לשינויים יש לפנות למאפייה';
    when 'document' then raise exception 'להזמנה #% כבר הופקה תעודת משלוח. לשינויים יש לפנות למאפייה', p_order_number;
    when 'blocked'  then raise exception 'הלקוח חסום — לשינויים יש לפנות למאפייה';
    else null;
  end case;
end;
$$;

revoke execute on function fn_raise_customer_lock(text, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- מוסיף מוצרים להזמנה קיימת (איחוד): מוצר שכבר בהזמנה — הכמות מתחברת לשורה הקיימת, והמחיר שלה
-- נשאר (snapshot מהאישור, או מחיר שהניהול קבע); מוצר חדש — שורה חדשה במחיר הלקוח הנוכחי.
-- p_lines: [{product_id, qty}]. הזמינות של מוצר חדש נבדקה לפני הקריאה.
create or replace function fn_merge_lines_into(p_target_id uuid, p_customer_id uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  with req as (
    select (e->>'product_id')::uuid as product_id, sum((e->>'qty')::numeric) as qty
    from jsonb_array_elements(p_lines) e
    group by 1
  )
  update order_lines ol
  set qty = ol.qty + req.qty
  from req
  where ol.id = (select x.id from order_lines x
                 where x.order_id = p_target_id and x.product_id = req.product_id
                 order by x.id limit 1);

  insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
  select p_target_id, p.id, p.name, p.sku, p.unit, req.qty, coalesce(cp.price, p.price)
  from (
    select (e->>'product_id')::uuid as product_id, sum((e->>'qty')::numeric) as qty
    from jsonb_array_elements(p_lines) e
    group by 1
  ) req
  join products p on p.id = req.product_id
  left join customer_prices cp on cp.product_id = p.id and cp.customer_id = p_customer_id
  where not exists (select 1 from order_lines x where x.order_id = p_target_id and x.product_id = req.product_id);
end;
$$;

revoke execute on function fn_merge_lines_into(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function fn_append_note(p_existing text, p_added text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(btrim(coalesce(p_added, '')), '') is null then p_existing
    when nullif(btrim(coalesce(p_existing, '')), '') is null then btrim(p_added)
    when btrim(p_existing) = btrim(p_added) then p_existing
    else btrim(p_existing) || ' | ' || btrim(p_added)
  end;
$$;

revoke execute on function fn_append_note(text, text) from public, anon, authenticated;

-- ההזמנה המאושרת של הלקוח ליום+סבב+סניף, שאליה מאחדים — לא מהזמנה קבועה (הוחלט 14.12: קבועה
-- נשארת נפרדת, גם מופע שמומש לפני הסגירה). הוותיקה ביותר, אם כבר יש כמה (נתונים מלפני ההחלטה).
create or replace function fn_find_merge_target(
  p_customer_id uuid, p_date date, p_round round_id, p_branch_id uuid, p_exclude_id uuid
)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select o.id from orders o
  where o.customer_id = p_customer_id
    and o.delivery_date = p_date
    and o.round = p_round
    and o.branch_id is not distinct from p_branch_id
    and o.status = 'approved'
    and o.source <> 'recurring'
    and o.id <> p_exclude_id
  order by o.created_at, o.id
  limit 1;
$$;

revoke execute on function fn_find_merge_target(uuid, date, round_id, uuid, uuid) from public, anon, authenticated;

-- מוצרים חדשים בהזמנה (שלא היו בה) חייבים להיות זמינים — כמו באישור. מוצר שכבר היה בהזמנה
-- נשאר גם אם הוסר מהקטלוג מאז, כדי שהלקוח יוכל לשנות הערה/כמות אחרת בלי להיתקע.
create or replace function fn_assert_new_products_available(p_order_id uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_missing     int;
  v_unavailable text;
begin
  select count(*) into v_missing
  from jsonb_array_elements(p_lines) e
  where not exists (select 1 from products p where p.id = (e->>'product_id')::uuid)
     or coalesce((e->>'qty')::numeric, 0) <= 0;
  if v_missing > 0 then
    raise exception 'רשימת המוצרים אינה תקינה';
  end if;

  select string_agg(distinct p.name, ', ') into v_unavailable
  from jsonb_array_elements(p_lines) e
  join products p on p.id = (e->>'product_id')::uuid
  where (p.deleted_at is not null or not p.available)
    and not exists (select 1 from order_lines ol where ol.order_id = p_order_id and ol.product_id = p.id);
  if v_unavailable is not null then
    raise exception 'המוצרים הבאים כבר לא זמינים: %', v_unavailable;
  end if;
end;
$$;

revoke execute on function fn_assert_new_products_available(uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- עריכת הזמנה מאושרת ע"י הלקוח: מוצרים, כמויות, הערה, תאריך, סבב וסניף.
-- מחזירה את ההזמנה שבה המוצרים נמצאים בסוף — ההזמנה עצמה, או ההזמנה שאליה אוחדה.
create or replace function rpc_customer_update_order(
  p_order_id            uuid,
  p_expected_updated_at timestamptz,
  p_lines               jsonb,
  p_note                text,
  p_delivery_date       date,
  p_round               round_id,
  p_branch_id           uuid
)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := fn_current_customer_id();
  v_customer    customers%rowtype;
  v_order       orders%rowtype;
  v_target      orders%rowtype;
  v_target_id   uuid;
  v_moved       boolean;
  v_old_lines   jsonb;
  v_result      orders%rowtype;
begin
  if v_customer_id is null or fn_is_admin() then
    raise exception 'פעולה זו זמינה ללקוח בלבד';
  end if;

  select * into v_order from orders where id = p_order_id and customer_id = v_customer_id for update;
  if not found then
    raise exception 'הזמנה לא נמצאה';
  end if;

  perform fn_raise_customer_lock(fn_order_customer_lock(v_order), v_order.number);

  if v_order.updated_at <> p_expected_updated_at then
    raise exception 'ההזמנה השתנתה בינתיים — רעננו ונסו שוב';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'להסרת כל המוצרים יש לבטל את ההזמנה';
  end if;
  perform fn_assert_new_products_available(p_order_id, p_lines);

  select * into v_customer from customers where id = v_customer_id;
  v_moved := p_delivery_date is distinct from v_order.delivery_date
          or p_round is distinct from v_order.round
          or p_branch_id is distinct from v_order.branch_id;

  if v_moved then
    if p_delivery_date is null
       or fn_cutoff_at(p_delivery_date) is null
       or now() >= fn_cutoff_at(p_delivery_date) then
      raise exception 'מועד הסגירה להזמנות ליום שנבחר כבר חלף';
    end if;
    if p_round is null or not (p_round = any(v_customer.allowed_rounds)) then
      raise exception 'הלקוח לא מורשה לסבב זה';
    end if;
    if p_branch_id is null then
      if exists (select 1 from customer_branches where customer_id = v_customer_id and active) then
        raise exception 'יש לבחור סניף';
      end if;
    elsif not exists (select 1 from customer_branches
                      where id = p_branch_id and customer_id = v_customer_id and active) then
      raise exception 'הסניף שנבחר אינו פעיל — יש לבחור סניף אחר';
    end if;

    v_target_id := fn_find_merge_target(v_customer_id, p_delivery_date, p_round, p_branch_id, p_order_id);
  end if;

  perform set_config('app.customer_order_rpc', 'on', true);

  if v_target_id is not null then
    -- העברה ליום שכבר יש בו הזמנה ← איחוד (הוחלט 14.12). גם היעד חייב להיות פתוח לשינוי.
    select * into v_target from orders where id = v_target_id for update;
    if fn_order_customer_lock(v_target) = 'document' then
      raise exception 'להזמנה #% ליום הזה כבר הופקה תעודת משלוח. לתוספות יש לפנות למאפייה', v_target.number;
    end if;
    perform fn_raise_customer_lock(fn_order_customer_lock(v_target), v_target.number);

    perform fn_merge_lines_into(v_target_id, v_customer_id, p_lines);
    update orders
    set note = fn_append_note(note, p_note), customer_edited_at = now()
    where id = v_target_id
    returning * into v_result;

    -- ההזמנה שהועברה לא נמחקת: "בוטלה — אוחדה להזמנה #…", עם השורות כפי שהיו לפני העריכה.
    update orders
    set status = 'cancelled', cancelled_by_customer = true, merged_into_order_id = v_target_id,
        customer_edited_at = now()
    where id = p_order_id;
  else
    -- החלפת השורות: מוצר שכבר היה בהזמנה שומר על השם, המק"ט והמחיר שלו (snapshot מהאישור, או
    -- מחיר שהניהול קבע); מוצר חדש — במחיר הלקוח הנוכחי. הלקוח לא שולח מחיר בכלל.
    -- השורות הישנות נשמרות במשתנה לפני המחיקה (ייחודיות הזמנה+מוצר לא מאפשרת מחיקה והכנסה
    -- באותה פקודה).
    select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'product_name', product_name,
                                                 'sku', sku, 'unit', unit, 'unit_price', unit_price)), '[]')
    into v_old_lines
    from order_lines where order_id = p_order_id;

    delete from order_lines where order_id = p_order_id;

    with req as (
      select (e->>'product_id')::uuid as product_id, sum((e->>'qty')::numeric) as qty
      from jsonb_array_elements(p_lines) e
      group by 1
    ),
    old as (
      select * from jsonb_to_recordset(v_old_lines)
        as x(product_id uuid, product_name text, sku text, unit unit_type, unit_price numeric)
    )
    insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
    select p_order_id, p.id,
           coalesce(old.product_name, p.name), case when old.product_id is null then p.sku else old.sku end,
           coalesce(old.unit, p.unit), req.qty,
           coalesce(old.unit_price, cp.price, p.price)
    from req
    join products p on p.id = req.product_id
    left join old on old.product_id = req.product_id
    left join customer_prices cp on cp.product_id = p.id and cp.customer_id = v_customer_id;

    update orders
    set note = nullif(btrim(coalesce(p_note, '')), ''),
        delivery_date = p_delivery_date, round = p_round, branch_id = p_branch_id,
        customer_edited_at = now()
    where id = p_order_id
    returning * into v_result;
  end if;

  return v_result;
end;
$$;

revoke execute on function rpc_customer_update_order(uuid, timestamptz, jsonb, text, date, round_id, uuid) from public, anon;
grant execute on function rpc_customer_update_order(uuid, timestamptz, jsonb, text, date, round_id, uuid) to authenticated;

-- ביטול הזמנה מאושרת ע"י הלקוח — אותם תנאים בדיוק כמו עריכה. שחזור נשאר פעולת ניהול.
create or replace function rpc_customer_cancel_order(p_order_id uuid, p_expected_updated_at timestamptz)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := fn_current_customer_id();
  v_order       orders%rowtype;
  v_result      orders%rowtype;
begin
  if v_customer_id is null or fn_is_admin() then
    raise exception 'פעולה זו זמינה ללקוח בלבד';
  end if;

  select * into v_order from orders where id = p_order_id and customer_id = v_customer_id for update;
  if not found then
    raise exception 'הזמנה לא נמצאה';
  end if;

  perform fn_raise_customer_lock(fn_order_customer_lock(v_order), v_order.number);

  if v_order.updated_at <> p_expected_updated_at then
    raise exception 'ההזמנה השתנתה בינתיים — רעננו ונסו שוב';
  end if;

  perform set_config('app.customer_order_rpc', 'on', true);
  update orders
  set status = 'cancelled', cancelled_by_customer = true, customer_edited_at = now()
  where id = p_order_id
  returning * into v_result;

  return v_result;
end;
$$;

revoke execute on function rpc_customer_cancel_order(uuid, timestamptz) from public, anon;
grant execute on function rpc_customer_cancel_order(uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- אישור הזמנה — כמו קודם, ובנתיב הלקוח: יום+סבב+סניף שכבר יש בו הזמנה מאושרת (לא מקבועה) ←
-- המוצרים מתווספים אליה, הטיוטה נמחקת, ומוחזרת ההזמנה הקיימת. יעד נעול (תעודה) ← נדחה, והטיוטה
-- נשארת כדי שהלקוח יבחר יום אחר.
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
  v_target_id   uuid;
  v_target      orders%rowtype;
  v_lock        text;
  v_lines       jsonb;
  v_result      orders%rowtype;
begin
  select * into v_order from orders where id = p_order_id for update;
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

  -- טיוטת עותק של עריכה נשמרת רק דרך rpc_customer_apply_edit — אישור שלה כהזמנה חדשה היה
  -- מכפיל את ההזמנה (או מאחד אותה לתוך המקור).
  if v_order.edit_of_order_id is not null then
    raise exception 'זו עריכה של הזמנה קיימת — יש לשמור אותה דרך "שמירת השינויים"';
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

  -- איחוד (החלטה 46) — נתיב הלקוח בלבד; הניהול לא מוגבל.
  if not v_is_admin then
    v_target_id := fn_find_merge_target(v_order.customer_id, v_order.delivery_date, v_order.round,
                                        v_order.branch_id, p_order_id);
  end if;

  if v_target_id is not null then
    -- הטיוטה לא עוברת ל-approved, ולכן טריגר הסניף לא רץ עליה — אותה בדיקה כאן. (היעד עצמו
    -- נמצא לפי אותו סניף, כך שסניף לא פעיל יכול להגיע לכאן רק אם הושבת מאז.)
    if v_order.branch_id is null then
      if exists (select 1 from customer_branches where customer_id = v_order.customer_id and active) then
        raise exception 'יש לבחור סניף';
      end if;
    elsif not exists (select 1 from customer_branches where id = v_order.branch_id and active) then
      raise exception 'הסניף שנבחר אינו פעיל — יש לבחור סניף אחר';
    end if;

    select * into v_target from orders where id = v_target_id for update;
    v_lock := fn_order_customer_lock(v_target);
    if v_lock = 'document' then
      raise exception 'להזמנה #% ליום הזה כבר הופקה תעודת משלוח. לתוספות יש לפנות למאפייה', v_target.number;
    end if;
    perform fn_raise_customer_lock(v_lock, v_target.number);

    select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty)) into v_lines
    from order_lines where order_id = p_order_id;

    perform set_config('app.customer_order_rpc', 'on', true);
    perform fn_merge_lines_into(v_target_id, v_order.customer_id, v_lines);
    update orders
    set note = fn_append_note(note, v_order.note), customer_edited_at = now()
    where id = v_target_id
    returning * into v_result;

    delete from orders where id = p_order_id;
    return v_result;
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

-- ---------------------------------------------------------------------------------------------
-- הפקת תעודת משלוח, צעד ראשון: נועל את ההזמנה ורושם `pending` לפני שה-edge פונה לריווחית. מרגע
-- ה-commit הלקוח כבר לא יכול לשנות אותה (fn_order_customer_lock ← 'document'), כך שהתעודה יוצאת
-- בדיוק עם מה שה-edge קורא אחרי הקריאה הזו. מחזיר את מזהה שורת ה-documents.
create or replace function rpc_begin_delivery_note(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders%rowtype;
  v_id    uuid;
begin
  if not fn_is_admin() then
    raise exception 'פעולה זו זמינה לניהול בלבד';
  end if;

  select * into v_order from orders where id = p_order_id for update;
  if not found or v_order.customer_id is not distinct from fn_demo_customer_id() then
    raise exception 'ההזמנה לא נמצאה';
  end if;
  if v_order.status not in ('approved', 'completed') then
    raise exception '%', case when v_order.status = 'cancelled'
                              then 'ההזמנה בוטלה — אין להפיק לה תעודה'
                              else 'ההזמנה עוד לא נשלחה' end;
  end if;
  if exists (select 1 from documents
             where order_id = p_order_id and type = 'delivery_note' and status = 'pending'
               and created_at > now() - interval '5 minutes') then
    raise exception 'תעודה להזמנה זו נמצאת בהפקה ממש עכשיו';
  end if;

  insert into documents (order_id, type, status)
  values (p_order_id, 'delivery_note', 'pending')
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function rpc_begin_delivery_note(uuid) from public, anon;
grant execute on function rpc_begin_delivery_note(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- עריכת הזמנה מהניהול — אטומית (קודם: מחיקה והכנסה בשתי קריאות מהדפדפן, שנפילה ביניהן
-- השאירה הזמנה ריקה, ושמירה של הלקוח ביניהן ערבבה שורות). השורות כמו שהמסך שולח היום (כולל
-- מחיר — אין שינוי התנהגות), עם נעילת שורה ובדיקת `updated_at`.
create or replace function rpc_admin_update_order(
  p_order_id            uuid,
  p_lines               jsonb,
  p_note                text,
  p_set_note            boolean,
  p_expected_updated_at timestamptz default null
)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order  orders%rowtype;
  v_result orders%rowtype;
begin
  if not fn_is_admin() then
    raise exception 'פעולה זו זמינה לניהול בלבד';
  end if;

  select * into v_order from orders where id = p_order_id for update;
  if not found or v_order.customer_id is not distinct from fn_demo_customer_id() then
    raise exception 'ההזמנה לא נמצאה';
  end if;
  if v_order.status = 'completed' then
    raise exception 'ההזמנה הושלמה ונעולה';
  end if;
  -- null רק למופע קבוע שהמסך מימש הרגע (rpc_materialize_recurring_occurrence) ועוד לא ראה אותו.
  if p_expected_updated_at is not null and v_order.updated_at <> p_expected_updated_at then
    raise exception 'ההזמנה השתנתה בינתיים — רעננו ונסו שוב';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'רשימת המוצרים אינה תקינה';
  end if;

  delete from order_lines where order_id = p_order_id;
  insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
  select p_order_id, (e->>'product_id')::uuid, e->>'product_name', nullif(e->>'sku', ''),
         (e->>'unit')::unit_type, (e->>'qty')::numeric, (e->>'unit_price')::numeric
  from jsonb_array_elements(p_lines) e;

  update orders
  set note = case when p_set_note then nullif(btrim(coalesce(p_note, '')), '') else note end,
      updated_at = now()
  where id = p_order_id
  returning * into v_result;

  return v_result;
end;
$$;

revoke execute on function rpc_admin_update_order(uuid, jsonb, text, boolean, timestamptz) from public, anon;
grant execute on function rpc_admin_update_order(uuid, jsonb, text, boolean, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- "עריכת ההזמנה" בצד הלקוח: טיוטת עותק (מוצרים, כמויות ומחירים כמו בהזמנה, אותו תאריך, סבב, סניף
-- והערה), שהלקוח עובד עליה בקטלוג ובסיכום כמו על הזמנה חדשה. אם כבר יש עותק שנפתח אחרי השינוי
-- האחרון בהזמנה — חוזרים אליו (הלקוח יצא באמצע); עותק ישן יותר נמחק ונוצר חדש.
create or replace function rpc_customer_start_edit(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := fn_current_customer_id();
  v_order       orders%rowtype;
  v_draft_id    uuid;
begin
  if v_customer_id is null or fn_is_admin() then
    raise exception 'פעולה זו זמינה ללקוח בלבד';
  end if;

  select * into v_order from orders where id = p_order_id and customer_id = v_customer_id for update;
  if not found then
    raise exception 'הזמנה לא נמצאה';
  end if;
  perform fn_raise_customer_lock(fn_order_customer_lock(v_order), v_order.number);

  select id into v_draft_id from orders
  where edit_of_order_id = p_order_id and status = 'draft' and created_at >= v_order.updated_at
  order by created_at desc
  limit 1;
  if v_draft_id is not null then
    return v_draft_id;
  end if;

  delete from orders where edit_of_order_id = p_order_id;

  perform set_config('app.customer_order_rpc', 'on', true);
  insert into orders (customer_id, status, delivery_date, round, branch_id, note, source, edit_of_order_id)
  values (v_customer_id, 'draft', v_order.delivery_date, v_order.round, v_order.branch_id, v_order.note,
          'manual', p_order_id)
  returning id into v_draft_id;

  insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
  select v_draft_id, product_id, product_name, sku, unit, qty, unit_price
  from order_lines where order_id = p_order_id;

  return v_draft_id;
end;
$$;

revoke execute on function rpc_customer_start_edit(uuid) from public, anon;
grant execute on function rpc_customer_start_edit(uuid) to authenticated;

-- "שמירת השינויים": מחיל את טיוטת העותק על ההזמנה המקורית (rpc_customer_update_order — כל
-- הבדיקות, כולל העברה ליום תפוס ← איחוד) ומוחק את העותק. ההזמנה השתנתה אחרי שהעותק נפתח
-- (למשל בעל המאפייה ערך אותה) ← נדחה, כדי לא לדרוס את השינוי שלו.
create or replace function rpc_customer_apply_edit(p_draft_id uuid)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid := fn_current_customer_id();
  v_draft       orders%rowtype;
  v_order       orders%rowtype;
  v_lines       jsonb;
  v_result      orders%rowtype;
begin
  if v_customer_id is null or fn_is_admin() then
    raise exception 'פעולה זו זמינה ללקוח בלבד';
  end if;

  select * into v_draft from orders
  where id = p_draft_id and customer_id = v_customer_id and status = 'draft' and edit_of_order_id is not null
  for update;
  if not found then
    raise exception 'העריכה לא נמצאה';
  end if;

  select * into v_order from orders where id = v_draft.edit_of_order_id for update;
  if v_order.updated_at > v_draft.created_at then
    raise exception 'ההזמנה השתנתה מאז שהתחלתם לערוך — פתחו את העריכה מחדש';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty)), '[]') into v_lines
  from order_lines where order_id = p_draft_id;

  v_result := rpc_customer_update_order(v_order.id, v_order.updated_at, v_lines, v_draft.note,
                                        v_draft.delivery_date, v_draft.round, v_draft.branch_id);

  delete from orders where id = p_draft_id;
  return v_result;
end;
$$;

revoke execute on function rpc_customer_apply_edit(uuid) from public, anon;
grant execute on function rpc_customer_apply_edit(uuid) to authenticated;
