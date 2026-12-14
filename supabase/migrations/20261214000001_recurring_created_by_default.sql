-- מי יצר הזמנה קבועה — הלקוח עצמו או בעל המאפייה (החלטה 28). עד עכשיו `recurring_orders.created_by`
-- נשאר ריק בכל השורות: לעמודה לא הייתה ברירת מחדל, והקוד לא שולח אותה (שלא כמו `orders.created_by`,
-- שברירת המחדל שלה היא auth.uid()). מעכשיו — אותו דבר כמו בהזמנות.
--
-- חל רק על הזמנות קבועות חדשות; את הקיימות אי אפשר לשחזר. ההזמנות שנוצרות מהקבועה מעתיקות את
-- `created_by` שלה (fn_materialize_recurring_occurrence_internal), כך שגם הן יראו מי הגדיר אותה.
-- שום קוד לא נשען על כך שהשדה ריק — הוא רק נקרא ומועבר הלאה.

alter table recurring_orders alter column created_by set default auth.uid();
