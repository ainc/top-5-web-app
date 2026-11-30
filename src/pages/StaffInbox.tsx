// Staff inbox button in the header. Kept separate from NotificationsPage so
// the header does not pull the full page into the initial bundle.

import { Inbox } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../auth";
import { refreshSeasonReminder, subscribeToNotices, unreadCount } from "../notifications";

export function StaffInbox() {
  const { profileId } = useAuth();
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(() => {
    if (!profileId) return;
    unreadCount(profileId)
      .then(setUnread)
      .catch(() => setUnread(0));
  }, [profileId]);

  useEffect(() => {
    if (!profileId) return;
    refreshSeasonReminder()
      .catch(() => undefined)
      .finally(refresh);
    const channel = subscribeToNotices(refresh);
    window.addEventListener("top5-notifications", refresh);
    return () => {
      window.removeEventListener("top5-notifications", refresh);
      void channel.unsubscribe();
    };
  }, [profileId, refresh]);

  const label = unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <NavLink
      to="/notifications"
      className={({ isActive }) => (isActive ? "inbox-link active" : "inbox-link")}
      aria-label={label}
      title={label}
    >
      <Inbox aria-hidden="true" />
      {unread > 0 ? <span className="inbox-count">{unread > 9 ? "9+" : unread}</span> : null}
    </NavLink>
  );
}
