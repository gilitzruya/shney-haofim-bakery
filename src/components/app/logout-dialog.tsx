import { useState } from "react";

import { Modal } from "@/components/app/modal";
import { supabase } from "@/lib/api/client";
import { forgetSavedAdminSession } from "@/lib/demo/demo-mode";

/**
 * התנתקות רק מהמכשיר הזה (`scope: "local"`). ברירת המחדל של Supabase מנתקת את המשתמש מכל
 * המכשירים: ב-23.12 בעל המאפייה התנתק מהטלפון, וזה ניתק גם את המחשב במאפייה ודרש קוד SMS
 * חדש. גם במצב הדגמה — כל המנהלים חולקים את משתמש ההדגמה.
 */
async function logout() {
  forgetSavedAdminSession();
  await supabase.auth.signOut({ scope: "local" });
  window.location.href = "/login";
}

/**
 * אישור לפני התנתקות — רוב מי שלוחץ "התנתקות" רק רוצה לסגור את האפליקציה, ואחרי התנתקות
 * יידרש לקוד SMS בכניסה הבאה. משותף לצד הלקוח ולצד הניהול.
 */
export function LogoutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [loading, setLoading] = useState(false);
  return (
    <Modal
      open={open}
      title="להתנתק מהמערכת?"
      description="אחרי ההתנתקות, בכניסה הבאה תצטרכו להזין שוב את מספר הטלפון ולקבל קוד חדש ב-SMS. ההתנתקות היא רק מהמכשיר הזה — מכשירים אחרים יישארו מחוברים."
      confirmLabel="התנתקות"
      destructive
      loading={loading}
      onConfirm={() => {
        setLoading(true);
        void logout();
      }}
      onClose={onClose}
    >
      <div className="rounded-xl bg-primary-soft p-3 text-[12.5px] leading-relaxed text-foreground">
        <div className="font-bold text-heading">רק רוצים לסגור את האפליקציה?</div>
        אין צורך להתנתק. פשוט סוגרים את האפליקציה או את הלשונית בדפדפן, ובפעם הבאה תיכנסו ישירות —
        בלי קוד.
      </div>
    </Modal>
  );
}
