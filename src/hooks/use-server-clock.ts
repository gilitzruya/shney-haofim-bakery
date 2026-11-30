import { useEffect, useSyncExternalStore } from "react";

import { applyServerClock, getServerClockVersion, subscribeServerClock } from "@/lib/cutoff";

/** כל כמה זמן חלון פתוח מסתנכרן מחדש (בנוסף לסנכרון כשחוזרים לחלון). */
const SYNC_INTERVAL_MS = 5 * 60 * 1000;

/** פער גדול מזה בין השרת למכשיר — כנראה תשובה שגויה, לא שעון מכשיר משובש; לא מחילים. */
const MAX_SKEW_MS = 36 * 60 * 60 * 1000;

/**
 * זמן השרת מכותרת `Date` של בקשה לאתר עצמו (אותו דומיין — הכותרת קריאה). ב-Vercel `Date` הוא
 * רגע התשובה גם כשהקובץ הגיע ממטמון — לא מוסיפים `Age` (זה הקדים את השעון בשעות, 30.11).
 * הכותרת בשניות שלמות, לכן +500ms לאמצע השנייה, ומעגנים לאמצע זמן הבקשה.
 */
async function syncServerClock(): Promise<void> {
  const sentAt = performance.now();
  const res = await fetch(`/manifest.webmanifest?clock=${Math.round(sentAt)}`, {
    method: "HEAD",
    cache: "no-store",
  });
  const receivedAt = performance.now();
  const serverMs = Date.parse(res.headers.get("date") ?? "");
  if (Number.isNaN(serverMs)) return;
  if (Math.abs(serverMs - Date.now()) > MAX_SKEW_MS) return;
  applyServerClock(serverMs + 500, (sentAt + receivedAt) / 2);
}

/** מסנכרן את שעון האפליקציה לשעון השרת — פעם אחת ברמת ה-root (`CutoffSync`). */
export function useServerClockSync() {
  useEffect(() => {
    const sync = () => {
      syncServerClock().catch(() => {
        // בלי רשת — נשארים עם השעון הקודם (או של המכשיר), וננסה בסנכרון הבא.
      });
    };
    sync();
    const interval = window.setInterval(sync, SYNC_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
}

/** גרסת השעון — מסך שמחשב "היום"/מועדי סגירה מתרנדר מחדש כשהשעון מסתנכרן. */
export function useServerClock(): number {
  return useSyncExternalStore(subscribeServerClock, getServerClockVersion, getServerClockVersion);
}
