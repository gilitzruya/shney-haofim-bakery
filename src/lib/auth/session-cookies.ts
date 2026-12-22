import { createServerFn } from "@tanstack/react-start";

import { reaffirmAuthCookies } from "@/lib/api/server-client";

/**
 * הדפדפן קורא לזה מיד אחרי שכתב בעצמו סשן חדש (כניסה בקוד, ריענון טוקן): השרת מחזיר את אותן
 * עוגיות ב-`Set-Cookie`, כך שהגרסה האחרונה שלהן היא תמיד של השרת ולא של `document.cookie`.
 * אין כאן פרמטרים ולא נתונים — רק העוגיות שהדפדפן כבר שלח.
 */
export const reaffirmSessionCookies = createServerFn({ method: "POST" }).handler(async () => {
  reaffirmAuthCookies();
  return null;
});
