/** Tells the header bell to refresh straight away instead of waiting for its next poll. */
export const NOTIFICATIONS_CHANGED = "medic1905:notifications-changed";

export function announceNotificationsChanged(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}
