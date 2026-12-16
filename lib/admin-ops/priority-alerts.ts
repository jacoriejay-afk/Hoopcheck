/** Staff-only queue presentation. No report text, requester identifiers or private evidence. */
export const ACTIVE_TICKET_STATUSES = ["open", "in_progress", "waiting_on_user"];
export const PRIORITY_TICKET_LEVELS = ["high", "urgent"];
export type PriorityAlert = { id: string; category: string; priority: string; status: string; created_at: string };
export function priorityAlerts(rows: readonly PriorityAlert[]): PriorityAlert[] {
  return rows.filter(row => ACTIVE_TICKET_STATUSES.includes(row.status) && PRIORITY_TICKET_LEVELS.includes(row.priority))
    .sort((a,b) => Number(b.priority === "urgent") - Number(a.priority === "urgent") || b.created_at.localeCompare(a.created_at));
}
export function alertDestination(category: string): string {
  return category === "security" ? "/admin/safety-center" : "/admin/support";
}
