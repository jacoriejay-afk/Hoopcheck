import { reviewClubReadUrl, type ReviewClubScope, type ReviewContext } from "../../../../lib/auth/apple-review-context.ts";
import { readTeamReviewEligibility, type TeamReviewEligibility } from "../../../../lib/career/team-review-eligibility.ts";
import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core.ts";
export type Review = { id: string; title: string | null; body: string | null; overall_rating: number | null; created_at: string };
export type ReviewAccess = { canReadFull: boolean; canWrite: boolean; teamReviewEligibility?: TeamReviewEligibility; reviews: Review[] };
export async function readReviewAccess(origin: string, token: string, id: string, signal?: AbortSignal, request: NativeJsonFetch = fetch, entityType: "womens-team" | "coach" | "team" | "league" = "womens-team"): Promise<ReviewAccess> {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) throw new Error("Invalid API origin");
  if (!["womens-team", "coach", "team", "league"].includes(entityType) || !token || token.length > 8192 || /\s/.test(token) || signal?.aborted || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Invalid review request");
  url.pathname = "/api/review-access";
  url.searchParams.set("entityType", entityType); url.searchParams.set("entityId", id);
  const load = () => request(url.toString(), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal });
  const response = signal ? await awaitAbortable(load, signal, "Review access cancelled") : await load();
  if (!response.ok || response.redirected || (response.url && response.url !== url.toString())) throw new Error("Review access unavailable");
  const data = signal ? await awaitAbortable(() => response.json(), signal, "Review access cancelled") : await response.json();
  if (signal?.aborted) throw new Error("Review access cancelled");
  if (!data || typeof data !== "object" || typeof data.canReadFull !== "boolean" || typeof data.canWrite !== "boolean") throw new Error("Invalid review response");
  const reviews: Review[] = data.canReadFull && Array.isArray(data.reviews) ? data.reviews.filter((r: unknown): r is Review => {
    if (!r || typeof r !== "object") return false;
    const row = r as Review;
    return typeof row.id === "string" && typeof row.created_at === "string" && (row.body === null || typeof row.body === "string") && (row.title === null || typeof row.title === "string") && (row.overall_rating === null || (typeof row.overall_rating === "number" && Number.isFinite(row.overall_rating) && row.overall_rating >= 0 && row.overall_rating <= 5));
  }).map((row: Review) => ({ id: row.id, title: row.title, body: row.body, overall_rating: row.overall_rating, created_at: row.created_at })) : [];
  const reason = readTeamReviewEligibility(data.teamReviewEligibility);
  return { canReadFull: data.canReadFull, canWrite: data.canWrite, ...(reason && (reason === "eligible") === data.canWrite ? { teamReviewEligibility: reason } : {}), reviews };
}

/** A completed member-only read belongs to one auth session, not just a user ID.
 * Token rotation within that session is tolerated; a different session is not. */
type ReviewSession = { access_token: string; user: { id: string } };
export function sameReviewSession(before: ReviewSession | null, after: ReviewSession | null): boolean {
  return Boolean(before?.access_token && before.user.id && after && before.user.id === after.user.id && sameAuthSessionToken(before.access_token, after.access_token));
}

// Only the signed bootstrap target can pass this one read adapter. All other
// generic first-party routes remain held, even after purchase.
export function reviewClubTransport(context:ReviewContext,scope:ReviewClubScope,token:string,id:string,request:NativeJsonFetch):NativeJsonFetch {
  return async(url,init)=>{
    const expected=reviewClubReadUrl(context,scope,token,id);
    if(url!==expected||(init.method!==undefined&&init.method!=="GET")||init.body!==undefined||
      init.headers.Authorization!==`Bearer ${token}`||init.cache!=="no-store"||init.redirect!=="error"||init.signal?.aborted)throw Error("Review access unavailable");
    const response=await request(expected,{method:"GET",headers:{Authorization:`Bearer ${token}`},cache:"no-store",redirect:"error",signal:init.signal});
    if(response.redirected||response.url!==expected||init.signal?.aborted)throw Error("Review access unavailable");
    reviewClubReadUrl(context,scope,token,id);
    return response;
  };
}
