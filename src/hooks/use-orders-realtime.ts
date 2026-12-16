import { useCallback, useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/api/client";
import { israelNow } from "@/lib/cutoff";

function nowHHMM(): string {
  const d = israelNow();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** מזרים עדכוני `orders` בזמן אמת למסכי הניהול: דף הבית (PRD §4.1/§8.2, החלטה 21), דף ההזמנות
 * ושני הדוחות (החלטה 49 — לקוח משנה ומבטל עד הסגירה, ודוח פתוח לא יכול להישאר ישן) — לא polling על טיימר. בנוסף לאירועי ה-Realtime עצמם:
 * רענון חד-פעמי כשהטאב חוזר לפוקוס, וכשהחיבור מתחבר מחדש אחרי ניתוק — תופס בדיוק את
 * מקרי הכשל (טלפון נרדם, ניתוק רשת זמני) בלי לירות בקשות מיותרות ברקע ללא הפסקה. */
export function useOrdersRealtime() {
  const queryClient = useQueryClient();
  // ערוץ לכל מסך: במעבר בין מסכים הישן עוד נסגר כשהחדש נפתח, ושם זהה היה מחזיר את הערוץ הנסגר.
  const channelId = useId();
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
    // הזמנה שנוצרה ממופע קבוע (גם כשהוא בוטל) מחליפה את המופע הווירטואלי.
    void queryClient.invalidateQueries({ queryKey: ["recurring", "occurrences"] });
    setLastUpdatedAt(nowHHMM());
  }, [queryClient]);

  useEffect(() => {
    const channel = supabase
      .channel(`admin-orders-${channelId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });

    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void supabase.removeChannel(channel);
    };
  }, [refresh, channelId]);

  return { refresh, lastUpdatedAt };
}
