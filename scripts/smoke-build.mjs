// בדיקת עשן ל-build של הייצור: מריץ את פונקציית השרת של Vercel שנבנתה (`bun run build`)
// ומבקש ממנה דפים, בלי Vercel ובלי רשת. נולד מתקלה ב-2026-12-14: ה-build עבר, `bun run dev`
// עבד, אבל בייצור כל דף החזיר 500 (createSsrRpc is not a function — מעגל ייבוא בין חלקי
// השרת, שקיים רק בקוד הארוז). רק הרצה של הקוד הארוז עצמו תופסת דבר כזה.
//
// שימוש: bun run build && node scripts/smoke-build.mjs
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const entry = resolve(".vercel/output/functions/__server.func/index.mjs");
if (!existsSync(entry)) {
  console.error("לא נמצא build — להריץ קודם bun run build");
  process.exit(1);
}

const { default: handler } = await import(pathToFileURL(entry).href);

// בלי סשן: /login מוצג (200), והשאר מפנים לכניסה (307). 500 = השרת נפל.
const expected = { "/login": 200, "/": 307, "/catalog": 307, "/admin": 307 };
let failed = false;
for (const [path, status] of Object.entries(expected)) {
  const res = await handler.fetch(new Request("http://localhost" + path), { waitUntil() {} });
  const ok = res.status === status;
  if (!ok) failed = true;
  console.log(`${ok ? "OK  " : "FAIL"} ${path} → ${res.status} (expected ${status})`);
}
process.exit(failed ? 1 : 0);
