-- מספר לקוח בריווחית לסניף (PRD החלטה 54): סניף יכול לקבל מספר לקוח משלו בריווחית, והתעודה של
-- הזמנה לסניף יוצאת על המספר הזה (edge_issue_document). ריק = קוד הלקוח, כמו עד היום. המבנה של
-- החלטה 25 לא משתנה: הסניפים בתוך הלקוח, מחירון אחד ואותם אנשי קשר.
--
-- כפילויות, נאכף כאן ולא רק ב-UI (כלל ברזל 3):
--   * סניפים של אותו לקוח יכולים לחלוק מספר (אזהרה בממשק בלבד).
--   * סניף פעיל של לקוח אחר עם אותו מספר — נחסם.
--   * קוד של לקוח אחר שאינו חסום (customers.code) — נחסם, עד שמוחקים או חוסמים אותו.
--   * שחרור חסימה / שינוי קוד / לקוח חדש עם קוד שכבר משויך לסניף פעיל של לקוח אחר — נחסם.
-- סניף מושבת לא תופס מספר (הוא לא מוצע להזמנות חדשות), אבל הפעלה מחדש שלו נבדקת שוב.

alter table customer_branches add column rivhit_code text
  check (rivhit_code ~ '^[0-9]+$');

create index customer_branches_rivhit_code_idx on customer_branches (rivhit_code)
  where rivhit_code is not null;

-- security definer: הבדיקה חייבת לראות את כל הלקוחות והסניפים, גם את מה שה-RLS מסתיר מהמנהל
-- (לקוח ההדגמה — הקוד שלו "DEMO" ממילא לא ספרות, כך שאין התנגשות ואין חשיפה).
-- נעילת advisory לפי המספר: שני מנהלים ששומרים במקביל את אותו מספר לא יעברו שניהם.
create or replace function fn_check_branch_rivhit_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch   text;
  v_customer text;
begin
  if new.rivhit_code is null or not new.active then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.rivhit_code is not distinct from old.rivhit_code
     and new.active = old.active
     and new.customer_id = old.customer_id then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('rivhit_code:' || new.rivhit_code));

  select b.name, c.name into v_branch, v_customer
  from customer_branches b
  join customers c on c.id = b.customer_id
  where b.rivhit_code = new.rivhit_code
    and b.active
    and b.customer_id <> new.customer_id
    and b.id <> new.id
  limit 1;
  if found then
    raise exception 'המספר % כבר משויך לסניף % של %', new.rivhit_code, v_branch, v_customer;
  end if;

  select c.name into v_customer
  from customers c
  where c.code = new.rivhit_code
    and c.id <> new.customer_id
    and not c.blocked
  limit 1;
  if found then
    raise exception 'המספר % שייך ללקוח %. כדי לשייך אותו לסניף, קודם מחקו או חסמו את הלקוח הזה. אם יש לו אנשי קשר שממשיכים להזמין, הוסיפו אותם קודם ללקוח %.',
      new.rivhit_code, v_customer,
      (select name from customers where id = new.customer_id);
  end if;
  return new;
end;
$$;

revoke execute on function fn_check_branch_rivhit_code() from public, anon, authenticated;

create trigger customer_branches_rivhit_code
  before insert or update of rivhit_code, active, customer_id on customer_branches
  for each row
  execute function fn_check_branch_rivhit_code();

-- הכיוון ההפוך: לקוח שהקוד שלו משויך לסניף פעיל של לקוח אחר לא יכול להיות לא-חסום — לא בשחרור
-- חסימה, לא בשינוי קוד ולא ביצירת לקוח חדש. אחרת הכפילות חוזרת מהדלת האחורית.
create or replace function fn_check_customer_code_vs_branches()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch   text;
  v_customer text;
begin
  if new.blocked then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.code is not distinct from old.code
     and not (old.blocked and not new.blocked) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('rivhit_code:' || new.code));

  select b.name, c.name into v_branch, v_customer
  from customer_branches b
  join customers c on c.id = b.customer_id
  where b.rivhit_code = new.code
    and b.active
    and b.customer_id <> new.id
  limit 1;
  if found then
    raise exception 'המספר % משויך לסניף % של %. קודם הסירו אותו מהסניף.', new.code, v_branch, v_customer;
  end if;
  return new;
end;
$$;

revoke execute on function fn_check_customer_code_vs_branches() from public, anon, authenticated;

create trigger customers_code_vs_branches
  before insert or update of code, blocked on customers
  for each row
  execute function fn_check_customer_code_vs_branches();
