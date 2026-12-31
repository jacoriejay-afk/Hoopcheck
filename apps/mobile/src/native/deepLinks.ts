import { reelSharePath, reelRouteSelection } from "../../../../lib/hoopreels/share-link.ts";
import {privateGroupNoticeEvent,privateGroupNoticeUrl} from "../../../../lib/hoopgroups/private-group-notice-route.ts";
import {preSignTeamFromQuery,preSignTeamHref} from "../../../../lib/pre-sign/checks.ts";
import {correctionRecordFromQuery,correctionSupportPath} from "./dataCorrection.ts";
import { conversationLinkId } from "./hoopChatLink.ts";
import { supportTopic } from "./supportTopic.ts";
import { nativeScheduleSection } from "./liveScheduleView.ts";
import { appRecoveryPath, recoveryLink } from "../../../../lib/auth/password-recovery.ts";

/** A shared group slug is a navigation hint, never an access credential. */
export function parseGroupInvite(value:unknown):string|null {
  return typeof value==="string" && /^[a-z0-9][a-z0-9-]{0,59}$/.test(value) ? value : null;
}
export function findInvitedGroup<T extends {slug:string}>(visibleGroups:readonly T[],slug:unknown):T|null {
  const valid=parseGroupInvite(slug);
  return valid ? visibleGroups.find(group=>group.slug===valid) ?? null : null;
}

const host = "hoopcheck.online";
export const canonicalWebOrigin = `https://${host}`;
const safeId = /^[A-Za-z0-9_-]{1,100}$/;
const commentLinksEnabled=()=>process.env.EXPO_PUBLIC_HOOPCHECK_COMMENT_ACTIONS==="true";
function oneLinkId(params:URLSearchParams,key:string){
  const values=params.getAll(key);
  return values.length===1?conversationLinkId(values[0]):null;
}

function nativeScopedFanCommentSuffix(params:URLSearchParams,club:string){
  if(process.env.EXPO_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED!=="true"||!conversationLinkId(club))return "";
  const group=oneLinkId(params,"fanGroup"),post=oneLinkId(params,"fanPost"),comment=oneLinkId(params,"fanComment");
  return group&&post&&comment?`?fanGroup=${group}&fanPost=${post}&fanComment=${comment}`:"";
}

export function nativeDestination(path: string): string {
  try {
    if (path.length > 8192) return "/";
    const isRelative = path.startsWith("/") && !path.startsWith("//");
    let url = new URL(path, canonicalWebOrigin);
    if (!isRelative && url.protocol === "hoopcheck:") {
      if (url.username || url.password || url.port) return "/";
      const nativePath = url.hostname ? `/${url.hostname}${url.pathname}` : url.pathname;
      url = new URL(`${nativePath}${url.search}${url.hash}`, canonicalWebOrigin);
    }
    if (url.protocol !== "https:" || url.hostname !== host || url.username || url.password || url.port) return "/";
    const parts = url.pathname.split("/").filter(Boolean);
    if (["/account/edit", "/account/security", "/account/career-history", "/account/owner-hq", "/account/ambassador-hq", "/account/creator-studio", "/account/verification", "/account/delete", "/account/watchlist", "/account/creator-showcase", "/account/reel-submissions", "/account/attendance"].includes(url.pathname)) return url.pathname;
    if (url.pathname === "/account/career-following") return "/account/career-following";
    if (url.pathname === "/team-hub" && url.hash === "#career-following") return "/account/career-following";
    if (url.pathname === "/creator-studio") return "/account/creator-studio";
    if (url.pathname === "/account/network" || ["/agents", "/creators"].includes(url.pathname)) {
      const kind = url.pathname === "/agents" ? "agents" : url.pathname === "/creators" ? "creators" : url.searchParams.get("kind");
      return "/account/network" + (kind === "agents" || kind === "creators" || kind === "safety" ? "?kind=" + kind : "");
    }
    if (url.pathname === "/owner-hq") return "/account/owner-hq";
    if (url.pathname === "/ambassador-hq") return "/account/ambassador-hq";
    if (parts.length === 3 && ["teams", "coaches", "leagues"].includes(parts[0]) && parts[2] === "review" && safeId.test(parts[1])) return `/${parts[0]}/${parts[1]}/review`;
    if (url.pathname === "/privacy-center" || url.pathname === "/account/privacy-center") {
      const request=url.searchParams.getAll("request");
      return "/account/privacy-center" + (request.length===1&&(request[0]==="deletion"||request[0]==="export")?"?request="+request[0]:"");
    }
    if (url.pathname === "/support" || url.pathname === "/account/support") {
      const reel = url.searchParams.get("reportReel");
      if (reel && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reel)) return "/account/support?reportReel=" + reel;
      const correction=correctionRecordFromQuery(url.searchParams);
      if(correction)return correctionSupportPath(correction,true)??"/account/support";
      const topic = supportTopic(url.searchParams.get("topic"))
        ?? (url.searchParams.get("scamAlert") === "1" ? "scam" : null)
        ?? (url.searchParams.get("accountCompromised") === "1" ? "compromised" : null)
        ?? (url.searchParams.get("membershipCancellation") === "1" ? "billing" : null)
        ?? (url.searchParams.get("agentVerification") === "1" ? "verification" : null);
      return "/account/support" + (topic ? "?topic=" + topic : "");
    }
    if (url.pathname === "/privacy" || url.pathname === "/terms" || url.pathname === "/account/policies") {
      const kind = url.pathname === "/terms" || (url.pathname === "/account/policies" && url.searchParams.get("kind") === "terms") ? "terms" : "privacy";
      return "/account/policies?kind=" + kind;
    }
    if (parts[0] === "team-hub" && parts[1] === "groups") {
      if (parts.length === 2) return "/team-hub/groups";
      if (parts.length === 3 && safeId.test(parts[2])) {
        const post=oneLinkId(url.searchParams,"post"),comment=oneLinkId(url.searchParams,"comment");
        const exact=commentLinksEnabled()&&conversationLinkId(parts[2])&&post&&comment;
        return `/team-hub/groups/${parts[2]}`+(exact?`?post=${post}&comment=${comment}`:"");
      }
    }
    if (url.pathname === "/") return "/";
    if (url.pathname === "/pre-sign") { const team=preSignTeamFromQuery(url.searchParams);return team?preSignTeamHref(team):"/pre-sign"; }
    if (url.pathname === "/copyright") return "/account/support?topic=copyright";
    if (url.pathname === "/company") return "/about";
    if (url.pathname === "/community-guidelines") return "/legal?document=community-guidelines";
    if (url.pathname === "/legal") {
      const doc=url.searchParams.get("document");
      return "/legal?document="+(doc==="terms"||doc==="community-guidelines"?doc:"privacy");
    }
    if (url.pathname === "/login" && !url.search && !url.hash) return "/sign-in";
    if (url.pathname === "/signup" && !url.search && !url.hash) return "/sign-up";
    if (url.pathname === "/feed/welcome") return "/feed-welcome";
    if (parts.length === 3 && parts[0] === "womens" && parts[1] === "teams" && safeId.test(parts[2])) return `/womens/${parts[2]}`+nativeScopedFanCommentSuffix(url.searchParams,parts[2]);
    if (parts.length === 3 && parts[0] === "womens" && parts[1] === "leagues" && safeId.test(parts[2])) return `/womens/leagues/${parts[2]}`;
    if (parts.length === 2 && ["teams", "womens", "leagues", "players", "coaches"].includes(parts[0]) && safeId.test(parts[1])) return `/${parts[0]}/${parts[1]}`+(["teams","womens"].includes(parts[0])?nativeScopedFanCommentSuffix(url.searchParams,parts[1]):"");
    if (url.pathname === "/messages") {
      // Preserve only the inbox intent, never a peer, thread, or conflicting hint.
      const direct=url.searchParams.getAll("dm");
      if(direct.length)return direct.length===1&&direct[0]==="1"&&Array.from(url.searchParams.keys()).length===1&&!url.hash?"/messages?dm=1":"/messages";
      const legacy=url.searchParams.getAll("thread"),canonical=url.searchParams.getAll("conversation");
      const notices=url.searchParams.getAll("groupNotice");
      if(notices.length)return notices.length===1&&!legacy.length&&!canonical.length
        ? privateGroupNoticeUrl(privateGroupNoticeEvent(notices[0]))??"/messages" : "/messages";
      const ids=[...canonical,...legacy];
      const id=ids.length===1?conversationLinkId(ids[0]):null;
      return id?"/messages?"+(canonical.length?"conversation":"thread")+"="+id:"/messages";
    }
    if (parts.length === 1 && ["account", "teams", "womens", "leagues", "players", "coaches", "dashboard", "settings", "membership", "messages", "feed-welcome", "about", "sign-in", "sign-up", "forgot-password", "choose-username"].includes(parts[0])) return url.pathname;
    if (url.pathname === "/feed" || url.pathname === "/fan-feed") {
      const posts=url.searchParams.getAll("post");
      const fragment=/^#post-(.+)$/i.exec(url.hash)?.[1];
      const comment=oneLinkId(url.searchParams,"comment"),exactPost=oneLinkId(url.searchParams,"post");
      const exactComments=url.searchParams.getAll("comments");
      // The web URL carries an equivalent hash for its existing scroll anchor.
      // Conflicting hints cannot substitute another post after sign-in.
      if(commentLinksEnabled()&&url.pathname==="/feed"&&comment&&exactPost&&
        exactComments.length===1&&exactComments[0]==="1"&&(!url.hash||conversationLinkId(fragment)===exactPost)){
        return `/feed?post=${exactPost}&comments=1&focus=1&comment=${comment}`;
      }
      const hints=[...posts,...(fragment?[fragment]:[])];
      const post=hints.length===1?conversationLinkId(hints[0]):null;
      const comments=url.searchParams.getAll("comments");
      return "/feed" + (post ? `?post=${post}${comments.length===1&&comments[0]==="1"?"&comments=1":""}` : "");
    }
    if (parts.length === 3 && parts[0] === "fan-live" && parts[1] === "room") {
      const id=conversationLinkId(parts[2]);
      if(url.searchParams.has("gameId"))return "/fan-live";
      return id?"/fan-live?gameId="+id:"/link-unavailable";
    }
    if (url.pathname === "/fan-live" || url.pathname === "/live-games") {
      const query = new URLSearchParams();
      const games=url.searchParams.getAll("gameId"),sides=url.searchParams.getAll("side");
      const id=games.length===1?conversationLinkId(games[0]):null,side=sides.length===1?sides[0]:null;
      if (id) query.set("gameId",id);
      if (side === "mens" || side === "womens") query.set("side",side);
      const sections=url.searchParams.getAll("section"),tabs=url.searchParams.getAll("tab");
      // Accept a website tab in the absence of a native selector. Multiple
      // selectors are ambiguous, and an exact room always takes precedence.
      const hints=[...sections,...tabs];
      const section=nativeScheduleSection(hints.length===1?hints[0]:null);
      if (!id && section!=="upcoming") query.set("section",section);
      const suffix = query.toString();
      return "/fan-live" + (suffix ? "?" + suffix : "");
    }
    if (url.pathname === "/notifications") {
      const tab = url.searchParams.get("tab");
      return "/notifications" + (tab === "chat" || tab === "requests" || tab === "activity" ? "?tab=" + tab : "");
    }
    if (url.pathname === "/connections") {
      const views=url.searchParams.getAll("view");
      return views.length===1&&views[0]==="followers"?"/connections?view=followers":"/connections";
    }
    if (url.pathname === "/reels") {
      const selection=reelRouteSelection(url.searchParams.getAll("post"));
      return selection.kind==="invalid"?"/feed":selection.kind==="post"?reelSharePath(selection.id)!:"/reels";
    }
    if (parts.length===2&&parts[0]==="hoopgroups") {
      const slug=parseGroupInvite(parts[1]);
      if(["group","invitation","channel"].some(key=>url.searchParams.has(key)))return "/hoopgroups";
      return slug?"/hoopgroups/"+encodeURIComponent(slug):"/link-unavailable";
    }
    if (url.pathname === "/hoopgroups") {
      const invitations=url.searchParams.getAll("invitation"),channels=url.searchParams.getAll("channel"),groups=url.searchParams.getAll("group");
      const hints=[...invitations,...channels];
      if(commentLinksEnabled()&&["parent","comment"].some(key=>url.searchParams.has(key))){
        const channel=oneLinkId(url.searchParams,"channel"),parent=oneLinkId(url.searchParams,"parent"),comment=oneLinkId(url.searchParams,"comment");
        return channel&&parent&&comment&&!groups.length&&!invitations.length
          ? `/hoopgroups?channel=${channel}&parent=${parent}&comment=${comment}`
          : "/hoopgroups";
      }
      if(hints.length){const id=hints.length===1&&groups.length===0?conversationLinkId(hints[0]):null;return id?"/hoopgroups?"+(invitations.length?"invitation":"channel")+"="+id:"/hoopgroups";}
      const slug = groups.length===1?parseGroupInvite(groups[0]):null;
      return "/hoopgroups" + (slug ? `?group=${encodeURIComponent(slug)}` : "");
    }
    if (url.pathname === "/search") {
      const query = new URLSearchParams();
      const term = url.searchParams.get("q");
      if (term) query.set("q", term.slice(0, 100));
      const serialized = query.toString();
      return "/search" + (serialized ? `?${serialized}` : "");
    }

    if (url.pathname === "/reset-password" || url.pathname === appRecoveryPath) {
      const fragment = new URLSearchParams(url.hash.slice(1));
      const link = recoveryLink(url.searchParams, fragment);
      if (link?.token) return `/reset-password?token_hash=${link.token}&type=recovery`;
      // The native recovery screen still requires this device’s recovery PKCE verifier.
      if (link?.code) return `/reset-password?code=${link.code}`;
      return url.search || url.hash ? "/reset-password?error_code=invalid_link" : "/reset-password";
    }
    if (url.pathname === "/auth/callback") {
      // Re-encode only the PKCE/error fields understood by native auth screens.
      // Invalid percent sequences must not reach the router's legacy decoder.
      const query = new URLSearchParams();
      const code = url.searchParams.get("code");
      if (code && code.length <= 2048 && url.searchParams.getAll("code").length === 1) query.set("code", code);
      const fragment = new URLSearchParams(url.hash.slice(1));
      for (const field of ["error", "error_description", "error_code"]) {
        const value = url.searchParams.get(field) ?? fragment.get(field);
        if (value) query.set(field, value.slice(0, 512));
      }
      const serialized = query.toString();
      return url.pathname + (serialized ? `?${serialized}` : "");
    }
    return "/link-unavailable";
  } catch { return "/"; }
}
