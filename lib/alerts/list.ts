export const ALERT_LIST_LIMIT = 100;
export const ALERT_FILTERS = [["all","All"],["unread","Unread"],["messages","Messages"],["groups","Groups"],["games","Games"],["clubs","Clubs"],["reviews","Reviews"],["trust","Trust & pay"]] as const;
export type AlertFilter = typeof ALERT_FILTERS[number][0];
type AlertSearchFields = { title: string; body: string; target_type: string; notification_type: string; read_at: string | null };
const reviewTypes = new Set(["review","rating","trust_score","pay_warning"]);
export function matchesAlertFilter(n: AlertSearchFields, filter: AlertFilter): boolean {
  switch (filter) {
    case "all": return true;
    case "unread": return !n.read_at;
    case "games": return n.target_type === "game";
    case "messages": return n.target_type === "conversation" || n.target_type === "contact_request" || n.target_type === "dm2_conversation";
    case "groups":return ["group_invite","group_discussion","private_group_event"].includes(n.target_type);
    case "clubs": return !["game","conversation","contact_request","dm2_conversation","group_invite","group_discussion","private_group_event","feed_post","follow_event"].includes(n.target_type) && !reviewTypes.has(n.notification_type);
    case "reviews": return reviewTypes.has(n.notification_type);
    case "trust": return n.notification_type === "trust_score" || n.notification_type === "pay_warning";
  }
}
export function matchesAlertSearch(n: Pick<AlertSearchFields, "title" | "body" | "notification_type">, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = [n.title, n.body, n.notification_type.replaceAll("_", " ")].join(" ").toLowerCase();
  return terms.every(term => text.includes(term));
}
