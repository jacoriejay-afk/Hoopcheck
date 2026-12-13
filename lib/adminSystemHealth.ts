export type ProbeState = "reachable" | "maintenance_announced" | "unavailable" | "unknown";
export type WebProbe = { state: ProbeState; checkedAt: string };
export const SERVICE_STATUS_PATH = "/api/service-status";
export const HEALTH_FRESH_MS = 90_000;
/** Only a fresh, recognized response confirms the web API answered. Never infer other provider health. */
export function parseWebStatus(value: unknown, now: number): ProbeState {
  if (!value || typeof value !== "object" || !Number.isFinite(now)) return "unknown";
  const row = value as Record<string,unknown>;
  const time = typeof row.observedAt === "string" ? Date.parse(row.observedAt) : NaN;
  if (row.version !== 1 || !Number.isFinite(time) || time > now + 15_000 || now - time > HEALTH_FRESH_MS) return "unknown";
  return row.status === "reachable" || row.status === "maintenance_announced" ? row.status : "unknown";
}
export async function probeWebApi(origin: "" | "https://hoopcheck.online", signal: AbortSignal, transport: typeof fetch = fetch, now = Date.now): Promise<WebProbe> {
  const result = (state: ProbeState): WebProbe => ({state, checkedAt: new Date(now()).toISOString()});
  if (signal.aborted) return result("unknown");
  try {
    const response = await transport(origin + SERVICE_STATUS_PATH, {method:"GET", cache:"no-store", redirect:"error", signal, headers:{Accept:"application/json"}});
    if (signal.aborted) return result("unknown");
    if (!response.ok) return result("unavailable");
    const payload: unknown = await response.json();
    return result(signal.aborted ? "unknown" : parseWebStatus(payload, now()));
  } catch { return result(signal.aborted ? "unknown" : "unavailable"); }
}
export type HealthSnapshot = { web: WebProbe; database: "reachable" | "unknown"; billingTickets: number | null; checkedAt: string };
export function healthLabel(state: ProbeState) {
  return {reachable:"Responding",maintenance_announced:"Maintenance announced",unavailable:"Check failed from this device",unknown:"Not confirmed"}[state];
}
export function isFreshHealth(checkedAt:string,now=Date.now()) {
  const age=now-Date.parse(checkedAt);return Number.isFinite(age)&&age>=0&&age<=HEALTH_FRESH_MS;
}
