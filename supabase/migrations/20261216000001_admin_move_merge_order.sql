-- החלטה 47 (2026-12-16): המנהל משנה תאריך, סבב וסניף של הזמנה קיימת (למשל: הוזמן ליום ראשון
-- במקום ליום שני), וכשביום החדש כבר יש הזמנה — בוחר אם לאחד או להשאיר נפרדות. אותה בחירה
-- ביצירת הזמנה ובשכפול בשם לקוח. בניגוד ללקוח (החלטה 46), איחוד קורה רק כשהמנהל ביקש אותו
-- במפורש (מזהה הזמנת היעד נשלח מהמסך), ושעת הסגירה לא מגבילה.

comment on column orders.merged_into_order_id is
  'ההזמנה אוחדה לתוך זו, והמוצרים עברו אליה. ע"י הלקוח (החלטה 46, cancelled_by_customer) או ע"י הניהול (החלטה 47).';

-- החלטה 48: מתי הניהול שינה את ההזמנה (מוצרים, הערה, מועד, סניף, איחוד אליה, שחזור) — לסימון
-- "עודכנה ע"י המאפייה" אצל הלקוח ובניהול. נקבע רק בשרת, כמו customer_edited_at.
alter table orders add column admin_edited_at timestamptz;

comment on column orders.admin_edited_at is 'הניהול שינה את ההזמנה אחרי שנוצרה (החלטה 48). נקבע רק ב-RPC של הניהול ובשחזור.';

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
    new.admin_edited_at := null;
    new.cancelled_by_customer := false;
    new.merged_into_order_id := null;
    new.edit_of_order_id := null;
  else
    new.customer_edited_at := old.customer_edited_at;
    new.admin_edited_at := old.admin_edited_at;
    new.cancelled_by_customer := old.cancelled_by_customer;
    new.merged_into_order_id := old.merged_into_order_id;
    new.edit_of_order_id := old.edit_of_order_id;
    -- שחזור ע"י הניהול: ההזמנה חיה שוב, כבר לא "בוטלה ע"י הלקוח" / "אוחדה".
    if old.status = 'cancelled' and new.status <> 'cancelled' then
      new.cancelled_by_customer := false;
      new.merged_into_order_id := null;
      new.admin_edited_at := now();
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- נועל את הזמנת היעד ומוודא שאפשר לאחד אליה: עדיין מאושרת, של אותו לקוח+יום+סבב+סניף, לא קבועה,
-- ובלי תעודת משלוח (שהופקה או בהפקה עכשיו) — מוצרים שנוספו אחרי התעודה לא היו מופיעים בה.
create or replace function fn_admin_lock_merge_target(
  p_target_id uuid, p_customer_id uuid, p_date date, p_round round_id, p_branch_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target orders%rowtype;
begin
  select * into v_target from orders where id = p_target_id for update;
  if not found
     or v_target.customer_id <> p_customer_id
     or v_target.status <> 'approved'
     or v_target.delivery_date is distinct from p_date
     or v_target.round <> p_round
     or v_target.branch_id is distinct from p_branch_id then
    raise exception 'ההזמנה שאליה רציתם לאחד השתנתה בינתיים — רעננו ונסו שוב';
  end if;
  if v_target.source = 'recurring' then
    raise exception 'לא ניתן לאחד עם הזמנה קבועה';
  end if;
  if exists (
    select 1 from documents d
    where d.order_id = p_target_id
      and d.type = 'delivery_note'
      and (d.status = 'issued' or (d.status = 'pending' and d.created_at > now() - interval '5 minutes'))
  ) then
    raise exception 'להזמנה #% כבר הופקה תעודת משלוח — אפשר רק להשאיר את ההזמנות נפרדות', v_target.number;
  end if;
end;
$$;

revoke execute on function fn_admin_lock_merge_target(uuid, uuid, date, round_id, uuid) from public, anon, authenticated;

-- כמו fn_merge_lines_into, אבל מוצר שעוד לא ביעד נכנס במחיר ששלח הניהול (המחיר שבהזמנה שעברה)
-- ולא במחיר המחירון של היום. מוצר שכבר ביעד — הכמות מתחברת והמחיר שביעד נשאר.
create or replace function fn_admin_merge_lines(p_target_id uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'רשימת המוצרים אינה תקינה';
  end if;

  insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
  select p_target_id, (e->>'product_id')::uuid, e->>'product_name', nullif(e->>'sku', ''),
         (e->>'unit')::unit_type, (e->>'qty')::numeric, (e->>'unit_price')::numeric
  from jsonb_array_elements(p_lines) e
  on conflict on constraint order_lines_order_product_unique
  do update set qty = order_lines.qty + excluded.qty;
end;
$$;

revoke execute on function fn_admin_merge_lines(uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- עריכת ניהול (מחליפה את הגרסה של 20261214000002): נוספו העברה ואיחוד.
-- p_delivery_date null = היום/סבב/סניף לא משתנים; אחרת שלושתם נקבעים לפי מה שנשלח.
-- p_merge_into_id = הזמנת היעד שהמנהל בחר לאחד אליה; null = ההזמנות נשארות נפרדות.
-- מחזירה את ההזמנה שבה המוצרים נמצאים בסוף.
drop function rpc_admin_update_order(uuid, jsonb, text, boolean, timestamptz);

create function rpc_admin_update_order(
  p_order_id            uuid,
  p_lines               jsonb,
  p_note                text,
  p_set_note            boolean,
  p_expected_updated_at timestamptz default null,
  p_delivery_date       date default null,
  p_round               round_id default null,
  p_branch_id           uuid default null,
  p_merge_into_id       uuid default null
)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order   orders%rowtype;
  v_result  orders%rowtype;
  v_note    text;
  v_moved   boolean;
  v_changed boolean;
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

  v_note := case when p_set_note then nullif(btrim(coalesce(p_note, '')), '') else v_order.note end;
  v_moved := p_delivery_date is not null
    and (p_delivery_date is distinct from v_order.delivery_date
         or p_round is distinct from v_order.round
         or p_branch_id is distinct from v_order.branch_id);

  if v_moved then
    if v_order.status <> 'approved' then
      raise exception 'אפשר להעביר רק הזמנה מאושרת';
    end if;
    if p_round is null then
      raise exception 'יש לבחור סבב אספקה';
    end if;
    -- הזמנה לתאריך שעבר נסגרת אוטומטית (job_close_completed_orders) ואי אפשר לתקן אותה.
    if p_delivery_date is distinct from v_order.delivery_date
       and p_delivery_date < (now() at time zone 'Asia/Jerusalem')::date then
      raise exception 'תאריך האספקה שנבחר כבר עבר';
    end if;
    if p_branch_id is distinct from v_order.branch_id and p_branch_id is not null
       and not exists (select 1 from customer_branches b
                       where b.id = p_branch_id and b.customer_id = v_order.customer_id and b.active) then
      raise exception 'הסניף שנבחר אינו פעיל — יש לבחור סניף אחר';
    end if;
    -- תעודה שנוצרת ברגע זה בריווחית כבר נושאת את התאריך הישן.
    if exists (
      select 1 from documents d
      where d.order_id = p_order_id and d.type = 'delivery_note'
        and d.status = 'pending' and d.created_at > now() - interval '5 minutes'
    ) then
      raise exception 'תעודת המשלוח של ההזמנה בהפקה ממש עכשיו — נסו שוב בעוד רגע';
    end if;
  end if;

  if p_merge_into_id is not null then
    if not v_moved or p_merge_into_id = p_order_id then
      raise exception 'אפשר לאחד רק בהעברת הזמנה ליום אחר';
    end if;
    if v_order.source = 'recurring' then
      raise exception 'לא ניתן לאחד הזמנה קבועה';
    end if;
    perform fn_admin_lock_merge_target(p_merge_into_id, v_order.customer_id, p_delivery_date, p_round, p_branch_id);
    perform fn_admin_merge_lines(p_merge_into_id, p_lines);

    perform set_config('app.customer_order_rpc', 'on', true);
    update orders set note = fn_append_note(note, v_note), admin_edited_at = now(), updated_at = now()
    where id = p_merge_into_id
    returning * into v_result;

    update orders set status = 'cancelled', merged_into_order_id = p_merge_into_id, cancelled_by_customer = false
    where id = p_order_id;
    perform set_config('app.customer_order_rpc', 'off', true);
    return v_result;
  end if;

  -- שמירה בלי שינוי אמיתי לא מסומנת אצל הלקוח כעדכון.
  v_changed := v_moved or v_note is distinct from v_order.note or exists (
    (select product_id, qty, unit_price from order_lines where order_id = p_order_id
     except
     select (e->>'product_id')::uuid, (e->>'qty')::numeric, (e->>'unit_price')::numeric from jsonb_array_elements(p_lines) e)
    union all
    (select (e->>'product_id')::uuid, (e->>'qty')::numeric, (e->>'unit_price')::numeric from jsonb_array_elements(p_lines) e
     except
     select product_id, qty, unit_price from order_lines where order_id = p_order_id)
  );

  delete from order_lines where order_id = p_order_id;
  insert into order_lines (order_id, product_id, product_name, sku, unit, qty, unit_price)
  select p_order_id, (e->>'product_id')::uuid, e->>'product_name', nullif(e->>'sku', ''),
         (e->>'unit')::unit_type, (e->>'qty')::numeric, (e->>'unit_price')::numeric
  from jsonb_array_elements(p_lines) e;

  perform set_config('app.customer_order_rpc', 'on', true);
  update orders
  set note            = v_note,
      admin_edited_at = case when v_changed then now() else admin_edited_at end,
      delivery_date   = case when v_moved then p_delivery_date else delivery_date end,
      round           = case when v_moved then p_round else round end,
      branch_id       = case when v_moved then p_branch_id else branch_id end,
      updated_at      = now()
  where id = p_order_id
  returning * into v_result;
  perform set_config('app.customer_order_rpc', 'off', true);

  -- מופע של הזמנה קבועה שעבר ליום אחר: מתנתק מהקבועה (אחרת היה מסתיר את המופע הרגיל של היום
  -- החדש), וביום המקורי נשארת רשומה מבוטלת — אחרת המערכת הייתה יוצרת את אותה אספקה שוב.
  if v_order.recurring_id is not null and v_result.delivery_date is distinct from v_order.delivery_date then
    update orders set recurring_id = null, source = 'admin'
    where id = p_order_id
    returning * into v_result;

    insert into orders (customer_id, branch_id, delivery_date, round, status, note, source, recurring_id, created_by)
    values (v_order.customer_id, v_order.branch_id, v_order.delivery_date, v_order.round, 'cancelled',
            format('הועברה ל-%s (הזמנה %s)', to_char(v_result.delivery_date, 'FMDD.FMMM'), v_result.number),
            'recurring', v_order.recurring_id, v_order.created_by);
  end if;

  return v_result;
end;
$$;

revoke execute on function rpc_admin_update_order(uuid, jsonb, text, boolean, timestamptz, date, round_id, uuid, uuid) from public, anon;
grant execute on function rpc_admin_update_order(uuid, jsonb, text, boolean, timestamptz, date, round_id, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- הזמנה חדשה/שכפול בשם לקוח ליום שכבר יש בו הזמנה, והמנהל בחר לאחד: לא נוצרת הזמנה, המוצרים
-- וההערה נוספים לקיימת.
create function rpc_admin_add_to_order(
  p_target_id     uuid,
  p_customer_id   uuid,
  p_delivery_date date,
  p_round         round_id,
  p_lines         jsonb,
  p_note          text,
  p_branch_id     uuid default null
)
returns orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result orders%rowtype;
begin
  if not fn_is_admin() then
    raise exception 'פעולה זו זמינה לניהול בלבד';
  end if;
  if p_customer_id is not distinct from fn_demo_customer_id() then
    raise exception 'ההזמנה לא נמצאה';
  end if;

  perform fn_admin_lock_merge_target(p_target_id, p_customer_id, p_delivery_date, p_round, p_branch_id);
  perform fn_admin_merge_lines(p_target_id, p_lines);

  perform set_config('app.customer_order_rpc', 'on', true);
  update orders set note = fn_append_note(note, p_note), admin_edited_at = now(), updated_at = now()
  where id = p_target_id
  returning * into v_result;
  perform set_config('app.customer_order_rpc', 'off', true);
  return v_result;
end;
$$;

revoke execute on function rpc_admin_add_to_order(uuid, uuid, date, round_id, jsonb, text, uuid) from public, anon;
grant execute on function rpc_admin_add_to_order(uuid, uuid, date, round_id, jsonb, text, uuid) to authenticated;
