// Persisted navigation state for OS-kill survival (owner spec, Dec 25, 2026).
//
// The record is written only on a real "background" transition, so a kill
// from the app switcher (which iOS delivers from "inactive", with no
// background transition) leaves no record and cold-starts to Home, while a
// system kill of a backgrounded app can restore within the resume window.
// The record is per-owner, one-shot (reading it consumes it), and validated
// against the live container's route names before it is ever applied.
import { RESUME_WINDOW_MS } from "./foregroundReturn.ts";

export const RESUME_RECORD_VERSION = 1;
const KEY_PREFIX = "hoopcheck:resume-state:v1:";
const MAX_RECORD_LENGTH = 64 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResumeStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};
export type ResumeRouteState = { index?: number; routes: ResumeRoute[] };
export type ResumeRoute = { name: string; params?: Record<string, unknown>; state?: ResumeRouteState };
export type ResumeNavigationState = { index: number; routes: ResumeRoute[] };

export function resumeRecordKey(owner: string) {
  return KEY_PREFIX + owner.toLowerCase();
}

function isValidNestedState(state: unknown, depth: number): boolean {
  if (depth > 4 || !state || typeof state !== "object") return false;
  const routes = (state as { routes?: unknown }).routes;
  if (!Array.isArray(routes)) return false;
  return routes.every(route => {
    if (!route || typeof route !== "object") return false;
    const nested = route as { name?: unknown; params?: unknown; state?: unknown };
    if (typeof nested.name !== "string") return false;
    if (nested.params !== undefined && (!nested.params || typeof nested.params !== "object")) return false;
    return nested.state === undefined || isValidNestedState(nested.state, depth + 1);
  });
}

function isValidRoute(route: unknown, routeNames: ReadonlySet<string>): route is ResumeRoute {
  if (!route || typeof route !== "object") return false;
  const candidate = route as { name?: unknown; params?: unknown; state?: unknown };
  if (typeof candidate.name !== "string" || !routeNames.has(candidate.name)) return false;
  if (candidate.params !== undefined && (!candidate.params || typeof candidate.params !== "object")) return false;
  // Nested navigator state is carried as produced by the live container; only
  // its shape is checked here (its route names belong to nested navigators).
  return candidate.state === undefined || isValidNestedState(candidate.state, 0);
}

export function encodeResumeRecord(owner: string, backgroundedAt: number, state: unknown): string | null {
  if (!uuid.test(owner) || !Number.isFinite(backgroundedAt) || backgroundedAt < 0) return null;
  if (!state || typeof state !== "object") return null;
  const routes = (state as { routes?: unknown }).routes;
  if (!Array.isArray(routes) || routes.length === 0) return null;
  try {
    const raw = JSON.stringify({ version: RESUME_RECORD_VERSION, owner, backgroundedAt, state });
    return raw.length <= MAX_RECORD_LENGTH ? raw : null;
  } catch { return null; }
}

export function decodeResumeRecord(raw: string | null, owner: string, now: number, routeNames: readonly string[]): ResumeNavigationState | null {
  if (!raw || raw.length > MAX_RECORD_LENGTH || !uuid.test(owner) || !Number.isFinite(now)) return null;
  let record: unknown;
  try { record = JSON.parse(raw); } catch { return null; }
  if (!record || typeof record !== "object") return null;
  const { version, owner: recordOwner, backgroundedAt, state } = record as { version?: unknown; owner?: unknown; backgroundedAt?: unknown; state?: unknown };
  if (version !== RESUME_RECORD_VERSION || typeof recordOwner !== "string" || recordOwner.toLowerCase() !== owner.toLowerCase()) return null;
  // Two minutes or longer is a fresh start on Home, never a restore.
  if (typeof backgroundedAt !== "number" || !Number.isFinite(backgroundedAt) || backgroundedAt < 0 ||
    now < backgroundedAt || now - backgroundedAt >= RESUME_WINDOW_MS) return null;
  if (!state || typeof state !== "object") return null;
  const names = new Set(routeNames);
  const saved = state as { index?: unknown; routes?: unknown };
  if (!Array.isArray(saved.routes) || saved.routes.length === 0) return null;
  if (!saved.routes.every(route => isValidRoute(route, names))) return null;
  const routes = (saved.routes as ResumeRoute[]).map(route => ({ ...route }));
  let index = saved.index;
  if (index === undefined) index = routes.length - 1;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= routes.length) return null;
  // Home (dashboard) always sits beneath the restored target; the signed-in
  // stack normally already starts there because cold entry replaces index.
  if (routes[0].name === "index" && names.has("dashboard")) routes[0] = { ...routes[0], name: "dashboard" };
  if (routes[0].name !== "dashboard" && names.has("dashboard")) {
    routes.unshift({ name: "dashboard" });
    index += 1;
  }
  return { index, routes };
}

export async function writeResumeRecord(storage: ResumeStorage, owner: string, backgroundedAt: number, state: unknown): Promise<boolean> {
  const raw = encodeResumeRecord(owner, backgroundedAt, state);
  if (!raw) return false;
  try { await storage.setItem(resumeRecordKey(owner), raw); return true; } catch { return false; }
}

// One-shot: the record is removed whether or not it proves restorable, so a
// stale or foreign record can never be applied by a later launch.
export async function takeResumeRecord(storage: ResumeStorage, owner: string, now: number, routeNames: readonly string[]): Promise<ResumeNavigationState | null> {
  if (!uuid.test(owner)) return null;
  const key = resumeRecordKey(owner);
  let raw: string | null = null;
  try { raw = await storage.getItem(key); } catch { return null; }
  if (raw === null) return null;
  try { await storage.removeItem(key); } catch { /* an unreadable record still expires by timestamp */ }
  return decodeResumeRecord(raw, owner, now, routeNames);
}

export async function clearResumeRecord(storage: ResumeStorage, owner: string): Promise<void> {
  if (!uuid.test(owner)) return;
  try { await storage.removeItem(resumeRecordKey(owner)); } catch { /* already gone */ }
}
