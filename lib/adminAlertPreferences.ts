/** A staff member's inbox default; never an authorization grant or a push opt-in. */
export const ADMIN_ALERT_FILTERS = ["all", "urgent", "security", "billing"] as const;
export type AdminAlertFilter = typeof ADMIN_ALERT_FILTERS[number];
export const ADMIN_ALERT_LABELS: Record<AdminAlertFilter,string> = {
  all: "All high-priority and urgent alerts", urgent: "Urgent only", security: "Security (plus all urgent)", billing: "Billing (plus all urgent)",
};
export function parseAdminAlertFilter(value:unknown):AdminAlertFilter|null {
  return typeof value === "string" && (ADMIN_ALERT_FILTERS as readonly string[]).includes(value) ? value as AdminAlertFilter : null;
}
export function matchesAdminAlertPreference(row:{priority:string;category:string}, filter:AdminAlertFilter):boolean {
  // A category preference must not suppress urgent work from another category.
  return row.priority === "urgent" || (row.priority === "high" && (filter === "all" || row.category === filter));
}
