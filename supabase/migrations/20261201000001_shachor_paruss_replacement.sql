-- תיקון נתונים (2026-12-01): "שחור פרוס" (מק"ט 21) נמחק ב-30.11 ונוצר מחדש כמוצר חדש. כל מה שהיה
-- קשור למוצר הישן נשאר עליו: 55 מחירים מיוחדים, ההזמנה הקבועה של מלון מגדלות (756), ושורה בהזמנה
-- 1329 שנשמרה ממסך העריכה בלי שם ובמחיר 0. המיגרציה מעבירה את כל אלה למוצר החדש.
-- לפי מזהים של הייצור. בסביבה שאין בה את המוצר החדש (המקומית — הקטלוג הועתק לפני 30.11) היא לא
-- משנה כלום.

-- 1. המחירים המיוחדים עוברים למוצר החדש (לא דורס מחיר שכבר הוגדר לו).
insert into customer_prices (customer_id, product_id, price)
select customer_id, 'fd7d6818-c39b-4c70-9a29-3240a466e13f', price
from customer_prices
where product_id = '2445f018-2100-4a11-9b49-fb272a5d7d66'
  and exists (select 1 from products where id = 'fd7d6818-c39b-4c70-9a29-3240a466e13f')
on conflict (customer_id, product_id) do nothing;

-- 2. הזמנות פתוחות של המוצר החדש שנוצרו לפני ההעתקה — המחיר המיוחד של הלקוח במקום מחיר הבסיס.
-- רק הזמנות שעוד לא הופקה להן תעודה, כדי לא לפתוח פער מול תעודה שכבר בריווחית.
update order_lines ol
set unit_price = cp.price
from orders o, customer_prices cp
where o.id = ol.order_id
  and cp.customer_id = o.customer_id
  and cp.product_id = ol.product_id
  and ol.product_id = 'fd7d6818-c39b-4c70-9a29-3240a466e13f'
  and o.status = 'approved'
  and ol.unit_price <> cp.price
  and not exists (select 1 from documents d where d.order_id = o.id);

-- 3. השורה השבורה בהזמנה 1329 — הופכת למוצר החדש, עם שם, מק"ט ומחיר הלקוח (אחרי שלב 1).
-- רק כשעוד אין תעודה ואין כבר שורה של המוצר החדש באותה הזמנה.
update order_lines ol
set product_id   = p.id,
    product_name = p.name,
    sku          = p.sku,
    unit         = p.unit,
    unit_price   = coalesce(
      (select cp.price from customer_prices cp where cp.customer_id = o.customer_id and cp.product_id = p.id),
      p.price
    )
from orders o, products p
where p.id = 'fd7d6818-c39b-4c70-9a29-3240a466e13f'
  and o.id = ol.order_id
  and o.number = 1329
  and o.status = 'approved'
  and ol.product_id = '2445f018-2100-4a11-9b49-fb272a5d7d66'
  and not exists (select 1 from documents d where d.order_id = o.id)
  and not exists (
    select 1 from order_lines x where x.order_id = ol.order_id and x.product_id = p.id
  );

-- 4. הזמנות קבועות — המוצר הישן מוחלף בחדש.
update recurring_order_lines rl
set product_id = 'fd7d6818-c39b-4c70-9a29-3240a466e13f'
where rl.product_id = '2445f018-2100-4a11-9b49-fb272a5d7d66'
  and exists (select 1 from products where id = 'fd7d6818-c39b-4c70-9a29-3240a466e13f')
  and not exists (
    select 1 from recurring_order_lines x
    where x.recurring_id = rl.recurring_id and x.product_id = 'fd7d6818-c39b-4c70-9a29-3240a466e13f'
  );
