-- מוצר שנמחק מהקטלוג לא נכנס יותר להזמנות קבועות: לא במופע הווירטואלי (מסכי הניהול והדוחות)
-- ולא בהזמנה שנוצרת בפועל. עד עכשיו המנוע העתיק כל שורה בתבנית גם אחרי מחיקת המוצר (2026-12-01,
-- "שחור פרוס" של מלון מגדלות). שורת התבנית עצמה נשארת — אם המוצר ישוחזר, היא תחזור לפעול.
-- שאר הגוף זהה ל-20261118000001_customer_branches.sql; ההרשאות לא משתנות ב-create or replace.

create or replace function fn_recurring_occurrences(p_date date)
returns table (
  recurring_id uuid,
  customer_id  uuid,
  branch_id    uuid,
  name         text,
  round        round_id,
  note         text,
  created_by   uuid,
  created_at   timestamptz,
  product_id   uuid,
  product_name text,
  sku          text,
  unit         unit_type,
  qty          numeric,
  unit_price   numeric
)
language sql
stable
set search_path = public
as $$
  select
    ro.id, ro.customer_id, ro.branch_id, ro.name, ro.round, ro.note, ro.created_by, ro.created_at,
    p.id, p.name, p.sku, p.unit, rol.qty,
    coalesce(cp.price, p.price) as unit_price
  from recurring_orders ro
  join recurring_order_lines rol on rol.recurring_id = ro.id
  join products p on p.id = rol.product_id
  left join customer_prices cp on cp.customer_id = ro.customer_id and cp.product_id = p.id
  where ro.status = 'active'
    and p.deleted_at is null
    and (ro.start_date is null or ro.start_date <= p_date)
    and extract(dow from p_date)::int = any(ro.weekdays)
    and not exists (
      select 1 from orders o where o.recurring_id = ro.id and o.delivery_date = p_date
    );
$$;

revoke execute on function fn_recurring_occurrences(date) from public, anon;
grant execute on function fn_recurring_occurrences(date) to authenticated;

create or replace function fn_materialize_recurring_occurrence_internal(
  p_recurring_id uuid,
  p_date         date,
  p_patch        jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing uuid;
  v_order_id uuid;
  v_rec      recurring_orders%rowtype;
  v_status   order_status;
  v_note     text;
begin
  select id into v_existing from orders where recurring_id = p_recurring_id and delivery_date = p_date;
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_rec from recurring_orders where id = p_recurring_id;
  if not found then
    raise exception 'הזמנה קבועה לא נמצאה';
  end if;

  v_status := case when coalesce((p_patch->>'cancel')::boolean, false) then 'cancelled' else 'approved' end;
  v_note   := coalesce(p_patch->>'note', v_rec.note);

  insert into orders (customer_id, branch_id, delivery_date, round, status, note, source, recurring_id, created_by)
  values (v_rec.customer_id, v_rec.branch_id, p_date, v_rec.round, v_status, v_note, 'recurring', v_rec.id, v_rec.created_by)
  returning id into v_order_id;

  if v_status = 'approved' then
    if p_patch ? 'lines' then
      -- One-off admin edit: the patch's line list replaces the template's for this date only.
      insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
      select v_order_id, p.id, p.name, p.sku, p.unit,
             (line->>'qty')::numeric,
             coalesce(cp.price, p.price)
      from jsonb_array_elements(p_patch->'lines') as line
      join products p on p.id = (line->>'product_id')::uuid
      left join customer_prices cp on cp.customer_id = v_rec.customer_id and cp.product_id = p.id
      where (line->>'qty')::numeric > 0
        and p.deleted_at is null;
    else
      insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
      select v_order_id, p.id, p.name, p.sku, p.unit, rol.qty,
             coalesce(cp.price, p.price)
      from recurring_order_lines rol
      join products p on p.id = rol.product_id
      left join customer_prices cp on cp.customer_id = v_rec.customer_id and cp.product_id = p.id
      where rol.recurring_id = v_rec.id
        and p.deleted_at is null;
    end if;
  end if;

  return v_order_id;
end;
$$;

revoke execute on function fn_materialize_recurring_occurrence_internal(uuid, date, jsonb) from public, anon, authenticated;
