import { nativeRawCapabilityAllowed } from "./reviewRawEffects.ts";
import {preSignTeamFromQuery,preSignTeamHref} from "../../../../lib/pre-sign/checks.ts";
import {correctionRecordFromQuery} from "./dataCorrection.ts";
import { conversationLinkId } from "./hoopChatLink.ts";
import { nativeDestination } from "./deepLinks.ts";
import { supportTopic } from "./supportTopic.ts";

let pending: string | null = null;
export function rememberDestination(path: string) {
  if(!nativeRawCapabilityAllowed("external-navigation")) { pending=null;return; }
  if (path.length > 8192 || !path.startsWith("/") || path.startsWith("//")) return;
  try {
    const url = new URL(path, "https://hoopcheck.online");
    if (url.origin !== "https://hoopcheck.online" || url.username || url.password) return;
    const root = /^\/(fan-live|notifications|hoopgroups|connections|feed|fan-feed|feed-welcome|reels|account|search|teams|womens|leagues|players|coaches|dashboard|settings|membership|messages|choose-username|pre-sign)$/;
    const account = /^\/account\/(edit|security|support|career-history|creator-studio|network|owner-hq|ambassador-hq|policies|privacy-center|verification|delete|watchlist|creator-showcase|reel-submissions|attendance)$/;
    const entity = /^\/(teams|womens|leagues|players|coaches)\/[A-Za-z0-9_-]{1,100}$/;
    const nested = /^\/(?:team-hub\/groups(?:\/[A-Za-z0-9_-]{1,100})?|womens\/leagues\/[A-Za-z0-9_-]{1,100}|(?:teams|coaches|leagues)\/[A-Za-z0-9_-]{1,100}\/review)$/;
    const groupPage = /^\/hoopgroups\/[a-z0-9][a-z0-9-]{0,59}$/;
    if (![root,account,entity,nested,groupPage].some(pattern=>pattern.test(url.pathname))) return;
    if(groupPage.test(url.pathname)&&["group","invitation","channel"].some(key=>url.searchParams.has(key))){pending="/hoopgroups";return;}
    if(url.pathname==="/pre-sign"){const team=preSignTeamFromQuery(url.searchParams);pending=team?preSignTeamHref(team):"/pre-sign";return;}
    const query = new URLSearchParams();
    // Reuse the ingress allowlist so pre-auth routing cannot drop validated
    // intents or accept competing Reel/private-group/privacy selectors.
    if (["/feed","/fan-feed","/reels","/messages","/account/privacy-center","/fan-live"].includes(url.pathname)) {
      pending = nativeDestination(path);
      return;
    }
    if ((url.pathname==="/hoopgroups"&&["parent","comment"].some(key=>url.searchParams.has(key))) ||
      (url.pathname.startsWith("/team-hub/groups/")&&url.searchParams.has("comment"))) {
      pending=nativeDestination(path);
      return;
    }
    if(entity.test(url.pathname)&&/^\/(teams|womens)\//.test(url.pathname)&&
      ["fanGroup","fanPost","fanComment"].some(key=>url.searchParams.has(key))) {
      pending=nativeDestination(path);
      return;
    }
    if (url.pathname === "/hoopgroups") {
      const invitations = url.searchParams.getAll("invitation"), channels = url.searchParams.getAll("channel");
      const hints = [...invitations, ...channels];
      const groups = url.searchParams.getAll("group");
      const id = hints.length === 1 && !groups.length ? conversationLinkId(hints[0]) : null;
      if (id) query.set(invitations.length ? "invitation" : "channel", id);
      else if (!hints.length) {
        const group = groups.length === 1 ? groups[0] : null;
        if (group && /^[a-z0-9][a-z0-9-]{0,59}$/.test(group)) query.set("group", group);
      }
    }
    if (url.pathname === "/notifications") {
      const tab=url.searchParams.get("tab"); if(tab==="activity"||tab==="chat"||tab==="requests")query.set("tab",tab);
    }
    if (url.pathname === "/account/support") {
      const correction=correctionRecordFromQuery(url.searchParams);
      if(correction){query.set("correctionKind",correction.kind);query.set("correctionId",correction.entityId);}
      const topic = supportTopic(url.searchParams.get("topic"));
      if (topic) query.set("topic", topic);
      const reel=url.searchParams.get("reportReel"); if(reel&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reel)) query.set("reportReel",reel);
    }
    if (url.pathname === "/account/policies") {
      const kind=url.searchParams.get("kind"); if(kind==="privacy"||kind==="terms")query.set("kind",kind);
    }
    if (url.pathname === "/account/network") {
      const kind=url.searchParams.get("kind"); if(kind==="agents"||kind==="creators"||kind==="safety")query.set("kind",kind);
    }
    if (url.pathname === "/search") {
      const term = url.searchParams.get("q"); if (term) query.set("q", term.slice(0, 100));
    }
    const suffix = query.toString();
    pending = url.pathname + (suffix ? `?${suffix}` : "");
  } catch { /* Untrusted links cannot retain credentials or affect sign-in. */ }
}
export function takeDestination(): string | null {
  const path = nativeRawCapabilityAllowed("external-navigation") ? pending : null;
  pending = null;
  return path;
}

export function hasPendingDestination(): boolean { return nativeRawCapabilityAllowed("external-navigation") && pending !== null; }
