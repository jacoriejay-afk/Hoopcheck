"use client";
import { verifiedGroupCount } from "../../../../apps/mobile/src/native/clubGroups";
import { readGroupActivity,createGroupActivityRefresh,type GroupActivity } from "../../../../apps/mobile/src/native/groupActivity";
import { groupActivityCountText,groupActivityText } from "../../../../lib/mobile-copy/group-activity-copy";
/* eslint-disable @next/next/no-img-element */

import {fanGroupStarters,fanGroupStarterDraft} from "../../../../lib/social/fan-group-starters";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import ClubBrandStudio from "../../../../components/ClubBrandStudio";
import { DestructiveActionDialog } from "../../../../components/DestructiveActionDialog";
import { PageShell } from "../../../../components/LayoutSystem";
import HoopLoading from "../../../../components/HoopLoading";
import { useLanguage } from "../../../../components/LanguageProvider";
import "../../../../app/hoopfeed-shared.css";
import "./fan-home-court.css";
import { clubCommentTarget, clubCommentUrl, exactClubComment } from "../../../../lib/social/club-comment-link";
import { useCommentChecks } from "../../../../apps/mobile/src/native/commentActions";

const commentActionsEnabled = process.env.NEXT_PUBLIC_HOOPCHECK_COMMENT_ACTIONS === "true";

type Summary = { group_name: string; member_count: number | null; activity?:GroupActivity|null; join_mode: "open" | "approval"; is_member: boolean; has_pending_request: boolean };
type GroupPost = { id: string; team_id: string; author_id: string; body: string; image_url: string | null; image_src?: string | null; is_pinned: boolean; created_at: string; profiles?: { display_name: string | null; avatar_url: string | null } | null };
type GroupComment = { id: string; post_id: string; author_id: string; body: string; created_at: string; profiles?: { display_name: string | null } | null };
type Member = { user_id: string; joined_at: string; moderator_type?: string | null; display_name?: string | null };

function ClubCommentRows({rows,owner,team,post,canCheck,onShareError}:{
  rows:GroupComment[];owner:string;team:string;post:string;canCheck:boolean;onShareError:()=>void;
}) {
  const checks=useCommentChecks(supabase,"clubgroup",owner,post,rows.map(row=>row.id),commentActionsEnabled);
  return <>{rows.map(row=>{
    const receipt=checks.rows[row.id];
    const url=clubCommentUrl(team,post,row.id);
    return <div key={row.id}><p><strong>{row.profiles?.display_name || "Fan"}:</strong> {row.body}</p>
      {receipt ? <div className="hc-team-fan-group-post-actions">
        {canCheck?<button type="button" className="hc-feed-action-pill" aria-pressed={receipt.checked} disabled={Boolean(checks.pending[row.id])} onClick={()=>void checks.toggle(row.id)}>{receipt.checked?"Remove Check":"Check"} · {receipt.total}</button>:<span>{receipt.total} Checks</span>}
        {url?<button type="button" className="hc-feed-action-pill" onClick={()=>{if(navigator.share)void navigator.share({url}).catch(e=>{if(e?.name!=="AbortError")onShareError();});else if(navigator.clipboard)void navigator.clipboard.writeText(url).catch(onShareError);else onShareError();}}>Share comment</button>:null}
      </div>:null}
      {checks.failure===row.id?<p role="alert">Could not update this Check.</p>:null}
    </div>;
  })}</>;
}

export default function TeamFanGroupPage() {
  const params = useParams();
  const router = useRouter();
  const { language,formatNumber,formatDate } = useLanguage();
  const teamId = String(params.teamId || "");
  const requestVersion = useRef(0);
  const [sharedMissing,setSharedMissing]=useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [teamName, setTeamName] = useState("");
  const [teamBasketballSide, setTeamBasketballSide] = useState<"mens" | "womens">("mens");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isModerator, setIsModerator] = useState(false);
  const [isFan, setIsFan] = useState(false);
  const [posts, setPosts] = useState<GroupPost[]>([]);
  const [comments, setComments] = useState<Record<string, GroupComment[]>>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [removal,setRemoval]=useState<{owner:string;team:string;postId:string}|null>(null);
  const removalLock=useRef(false);
  const teamProfileHref = (teamBasketballSide === "womens" ? "/womens/" : "/teams/") + teamId;

  const clearGroup = useCallback(() => {
    setRemoval(null);
    setSummary(null);
    setIsModerator(false);
    setIsFan(false);
    setPosts([]);
    setComments({});
    setMembers([]);
    setDraft("");
    setPhoto(null);
    setCommentDrafts({});
  }, []);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    const links=new URLSearchParams(window.location.search);
    const target=commentActionsEnabled?clubCommentTarget(links.get("post"),links.get("comment")):null;
    const isCurrent = () => requestVersion.current === version;
    const { data: { user: currentUser } } = await supabase.auth.getUser();
    if (!isCurrent()) return;
    setUser(currentUser);
    if (!currentUser) {
      clearGroup();
      setLoading(false);
      return;
    }
    const [{ data: profile }, { data: team }, { data: summaryRows }, { data: moderators }, { data: ownMembership, error: ownMembershipError }, { data: moderatorAccess }] = await Promise.all([
      supabase.from("profiles").select("account_type").eq("id", currentUser.id).maybeSingle(),
      supabase.from("teams").select("name,basketball_type").eq("id", teamId).maybeSingle(),
      supabase.rpc("get_team_fan_group_summary", { p_team_id: teamId }),
      supabase.from("team_fan_group_moderators").select("user_id,moderator_type").eq("team_id", teamId),
      supabase.from("team_fan_group_members").select("user_id").eq("team_id", teamId).eq("user_id", currentUser.id).maybeSingle(),
      supabase.rpc("is_team_fan_group_moderator", { p_team_id: teamId })
    ]);
    if (!isCurrent()) return;
    const moderator = moderatorAccess === true;
    setTeamName(team?.name || "Team");
    setTeamBasketballSide(team?.basketball_type === "womens" ? "womens" : "mens");
    setIsFan(profile?.account_type === "fan");
    const row = Array.isArray(summaryRows) ? summaryRows[0] : summaryRows;
    setSummary(row ? { ...row, is_member: !ownMembershipError && Boolean(ownMembership), member_count: verifiedGroupCount(row.member_count) } : null);
    if (ownMembershipError) setMessage("Could not verify your group membership. Please refresh and try again.");
    if (profile?.account_type !== "fan" && !moderator) { router.replace((team?.basketball_type === "womens" ? "/womens/" : "/teams/") + teamId); return; }
    setIsModerator(moderator);
    if ((!ownMembershipError && Boolean(ownMembership)) || moderator) {
      const postQuery = () => supabase.from("team_fan_group_posts")
        .select("id,team_id,author_id,body,image_url,is_pinned,created_at,profiles:profiles!team_fan_group_posts_author_id_fkey(display_name,avatar_url)")
        .eq("team_id", teamId).eq("status", "published").order("is_pinned", { ascending: false }).order("created_at", { ascending: false });
      const {data:postRows}=await postQuery();
      let visiblePosts=postRows || [];
      if(target&&!visiblePosts.some((p:any)=>p.id===target.post)) {
        const {data:sharedPosts}=await postQuery().eq("id",target.post);
        visiblePosts=[...(sharedPosts || []),...visiblePosts];
      }
      const normalized = await Promise.all(visiblePosts.map(async (p: any) => {
        const { data: signed } = p.image_url ? await supabase.storage.from("fan-group-images").createSignedUrl(p.image_url, 600) : { data: null };
        return { ...p, image_src: signed?.signedUrl || null, profiles: Array.isArray(p.profiles) ? p.profiles[0] : p.profiles };
      }));
      if (!isCurrent()) return;
      setPosts(normalized as GroupPost[]);
      const ids = normalized.map((p: any) => p.id);
      if (ids.length) {
        const { data: commentRows } = await supabase.from("team_fan_group_comments")
          .select("id,post_id,author_id,body,created_at,profiles:profiles!team_fan_group_comments_author_id_fkey(display_name)")
          .in("post_id", ids).order("created_at", { ascending: true });
        const grouped: Record<string, GroupComment[]> = {};
        (commentRows || []).forEach((c: any) => {
          (grouped[c.post_id] ||= []).push({ ...c, profiles: Array.isArray(c.profiles) ? c.profiles[0] : c.profiles });
        });
        if(target) {
          let found=Boolean(grouped[target.post]?.some(comment=>comment.id===target.comment));
          if(!found&&ids.includes(target.post)) {
            const {data}=await supabase.rpc("clubgroup_exact_comment",{p_post:target.post,p_comment:target.comment});
            const exact=exactClubComment(data,target.post,target.comment);
            if(exact) { (grouped[target.post] ||= []).unshift({...exact,author_id:"",created_at:"",profiles:null}); found=true; }
          }
          if(!isCurrent())return;
          setSharedMissing(!found);
        } else setSharedMissing(false);
        if (!isCurrent()) return;
        setComments(grouped);
      } else { setComments({}); setSharedMissing(Boolean(target)); }
    } else { setPosts([]); setComments({}); setSharedMissing(false); }
    if (moderator) {
      const { data: memberRows } = await supabase.from("team_fan_group_members").select("user_id,joined_at").eq("team_id", teamId).order("joined_at", { ascending: true });
      const ids = [...new Set((memberRows || []).map((m: any) => m.user_id))];
      const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,display_name").in("id", ids) : { data: [] as any[] };
      const names = Object.fromEntries((profiles || []).map((p: any) => [p.id, p.display_name]));
      const modMap = Object.fromEntries((moderators || []).map((m: any) => [m.user_id, m.moderator_type]));
      if (!isCurrent()) return;
      setMembers((memberRows || []).map((m: any) => ({ ...m, display_name: names[m.user_id], moderator_type: modMap[m.user_id] || null })));
    } else {
      setMembers([]);
    }
    setLoading(false);
  }, [clearGroup, teamId, router]);

  useEffect(() => {
    void load();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT") return;
      requestVersion.current++;
      clearGroup();
      setUser(null);
      setLoading(false);
    });
    return () => {
      requestVersion.current++;
      subscription.unsubscribe();
    };
  }, [clearGroup, load]);

  // Refresh only the authoritative aggregate while this same account is visible.
  const countOwner = typeof user?.id === "string" ? user.id : "";
  const verifiedOwnMember = summary?.is_member===true;
  useEffect(() => {
    if (!countOwner || !teamId) return;
    let active = true;
    let request: AbortController | null = null;
    const activityRefresh=createGroupActivityRefresh();
    const refreshCount = async () => {
      if (!active || document.visibilityState !== "visible" || request) return;
      const version = requestVersion.current;
      const controller = new AbortController();
      request = controller;activityRefresh.cancel();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token || session.user.id !== countOwner || !active || controller.signal.aborted) return;
        const bearer = "Bearer " + session.access_token;
        const result = await supabase.rpc("get_team_fan_group_summary", { p_team_id: teamId }).setHeader("Authorization", bearer).abortSignal(controller.signal);
        const { data: { session: latest } } = await supabase.auth.getSession();
        if (!active || controller.signal.aborted || requestVersion.current !== version ||
            !latest || latest.user.id !== countOwner || latest.access_token !== session.access_token || document.visibilityState !== "visible") return;
        const row = Array.isArray(result.data) ? result.data[0] : result.data;
        const count = result.error ? null : verifiedGroupCount(row?.member_count);
        setSummary(previous => previous ? { ...previous, member_count: count, activity:null } : previous);
        if(verifiedOwnMember&&!result.error&&row?.is_member===true&&process.env.NEXT_PUBLIC_HOOPGROUPS_FAN_RECENT_ACTIVITY_ENABLED==="true")activityRefresh.run(async signal=>{
          const value=await readGroupActivity(supabase,teamId,"fan",bearer,signal);
          const {data:{session:after}}=await supabase.auth.getSession();
          return !signal.aborted&&after!==null&&after.user.id===countOwner&&after.access_token===session.access_token?value:null;
        },value=>{if(active&&requestVersion.current===version&&document.visibilityState==="visible")setSummary(previous=>previous?.is_member?{...previous,activity:value}:previous);});
      } catch {
        if (active && !controller.signal.aborted && requestVersion.current === version) setSummary(previous => previous ? { ...previous, member_count: null, activity:null } : previous);
      } finally { window.clearTimeout(timeout); if (request === controller) request = null; }
    };
    const visibility = () => {
      if (document.visibilityState !== "visible") { activityRefresh.cancel();request?.abort(); return; }
      void refreshCount();
    };
    const timer = window.setInterval(() => void refreshCount(), 30000);
    document.addEventListener("visibilitychange", visibility);
    return () => { active = false; activityRefresh.dispose();request?.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", visibility); };
  }, [countOwner, teamId, verifiedOwnMember]);

  async function act(action: string, values: Record<string, string> = {}, image?: File | null) {
    if (!user) return;
    setBusy(true); setMessage("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token || session.user.id!==user.id) { setMessage("Your session expired. Please sign in again."); return; }
      const form = new FormData();
      form.append("action", action); form.append("team_id", teamId);
      Object.entries(values).forEach(([key, value]) => form.append(key, value));
      if (image) form.append("image", image);
      const response = await fetch("/api/fan-groups", { method: "POST", headers: { Authorization: "Bearer " + session.access_token }, body: form });
      const result = await response.json().catch(() => ({}));
      setMessage(result.message || (response.ok && result.ok ? action === "join" ? "You joined the Fan Group." : action === "leave" ? "You left the Fan Group." : "Saved." : "That action could not be completed."));
      if (response.ok && result.ok) {
        if (action === "join" || action === "leave") {
          // The mutation can be idempotent. Never infer a new aggregate count from it.
          setSummary(current => current ? { ...current, member_count: null, activity:null, is_member: action === "leave" ? false : current.is_member } : current);
          if (action === "leave") { setPosts([]); setComments({}); }
        }
        await load();
      }
      return result;
    } catch {
      setMessage("Connection failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!draft.trim() && !photo) return;
    const result = await act("create_post", { body: draft }, photo);
    if (result?.ok) { setDraft(""); setPhoto(null); }
  }
  async function comment(postId: string) {
    const body = (commentDrafts[postId] || "").trim();
    if (!body) return;
    const result = await act("comment", { body, post_id: postId });
    if (result?.ok) setCommentDrafts(old => ({ ...old, [postId]: "" }));
  }
  if (loading) return <PageShell><main className="page-shell hc-feed-page"><div className="page-container"><HoopLoading label="Loading Fan Group…" /></div></main></PageShell>;
  if (!user) return <PageShell><main className="page-shell hc-feed-page"><div className="page-container"><section className="hero-card"><h1>Sign in to join this Fan Group</h1><Link className="btn" href="/login">Sign in</Link></section></div></main></PageShell>;
  if (!summary) return <PageShell><main className="page-shell hc-feed-page"><div className="page-container"><h1>Fan Group unavailable</h1><Link href={teamProfileHref}>Back to team</Link></div></main></PageShell>;

  const canParticipate = isFan && summary.is_member;

  return <PageShell><main className="page-shell hc-feed-page hc-team-fan-group-page"><div className="page-container">
    <nav className="actions" aria-label="Fan group navigation"><Link className="btn" href={teamProfileHref}>Team page</Link><Link className="btn" href="/team-hub">Your teams</Link></nav>
    <section className="hc-fan-home-court" aria-labelledby="fan-home-court-title">
      <div className="hc-fan-home-court__lines" aria-hidden="true" />
      <div className="hc-fan-home-court__content">
        <p className="eyebrow">FAN HQ · OFFICIAL COMMUNITY</p>
        <h1 id="fan-home-court-title">{summary.group_name}</h1>
        <p>{teamName}’s home court for match-night talk, club updates and supporter traditions.</p>
        <p className="hc-fan-home-court__roster">{summary.member_count === null ? groupActivityText(language,"unavailable") : groupActivityCountText(language,"members",formatNumber(summary.member_count))}{summary.is_member&&summary.activity&&summary.activity.recentMembers!==null&&summary.activity.coverage!=="unavailable"?<small> · {groupActivityCountText(language,summary.activity.coverage,formatNumber(summary.activity.recentMembers))}</small>:null}</p>
      </div>
    </section>
    <ClubBrandStudio directory={teamBasketballSide==="womens"?"women":"men"} clubId={teamId} edit />
    {!summary.is_member && (!isModerator || isFan) && <section className="dashboard-card hc-feed-shared-card hc-team-fan-group-locked"><h2>{isModerator ? "Join to post or comment" : "Join to see the conversation"}</h2><p className="muted">Fans can post and comment after joining the group.</p>{summary.join_mode === "open" ? <button className="btn" disabled={busy} onClick={() => void act("join")}>Join Fan Group</button> : <button className="btn" disabled={busy || summary.has_pending_request} onClick={() => void act("join")}>{summary.has_pending_request ? "Request Pending" : "Request to Join"}</button>}</section>}
    {(summary.is_member || isModerator) && <>
      {sharedMissing?<p role="status">This shared comment is unavailable.</p>:null}
      {canParticipate && <section className="dashboard-card hc-feed-composer hc-team-fan-group-composer hc-liquid-glass-group-composer"><div className="hc-team-group-posting-target"><span className="card-kicker">POST TO THE GROUP</span><strong>Posting to {teamName} fans</strong><small>{summary.group_name}</small></div><div className="actions" aria-label="Supporter discussion starters">{fanGroupStarters.map(starter=><button key={starter.id} type="button" className="btn" disabled={busy} onClick={()=>{setDraft(previous=>fanGroupStarterDraft(previous,starter.id));document.getElementById("fan-group-post-body")?.focus();}}>{starter.label}</button>)}</div><textarea id="fan-group-post-body" value={draft} maxLength={2000} rows={3} onChange={e => setDraft(e.target.value)} placeholder="Share something with the fans…" /><div className="hc-feed-composer__footer"><label className="hc-feed-photo-button">Photo<input type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" onChange={e => setPhoto(e.target.files?.[0] || null)} /></label><span className="hc-feed-counter">{draft.length}/2000</span><button className="btn hc-feed-post-button" disabled={busy || (!draft.trim() && !photo)} onClick={() => void publish()}>{busy ? "Posting…" : "Post"}</button></div>{photo && <p className="muted">{photo.name} · <button type="button" onClick={() => setPhoto(null)}>Remove</button></p>}</section>}
      <section className="hc-feed-stream" aria-label="Fan Group posts">{posts.length ? posts.map(post => <article key={post.id} className="dashboard-card hc-feed-shared-card hc-team-fan-group-post">
        <header className="hc-feed-post-header"><div className="hc-feed-shared-author"><div className="hc-feed-post-author__meta"><strong>{post.profiles?.display_name || "Fan"}</strong><small>{new Date(post.created_at).toLocaleString()}</small></div></div><span className="hc-feed-post-topic">{summary.group_name}</span>{post.is_pinned && <span className="hc-feed-post-topic">PINNED</span>}</header>
        {post.body && <div className="hc-feed-post-body"><p>{post.body}</p></div>}
        {post.image_src && <img src={post.image_src} alt="Fan Group post" className="hc-feed-post-image"/>}
        <div className="hc-team-fan-group-post-actions">{canParticipate && <button type="button" className="hc-feed-action-pill" onClick={() => { const reason = window.prompt("Why are you reporting this post?"); if (reason) void act("report_post", { post_id: post.id, reason }); }}>Report</button>}{isModerator && <><button type="button" className="hc-feed-action-pill" onClick={() => void act("pin_post", { post_id: post.id })}>Pin</button><button type="button" className="hc-feed-action-pill" disabled={busy} onClick={() => setRemoval({owner:user.id,team:teamId,postId:post.id})}>Remove</button></>}</div>
        <div className="hc-team-fan-group-comments">{user?.id?<ClubCommentRows key={user.id+":"+post.id} rows={comments[post.id]||[]} owner={user.id} team={teamId} post={post.id} canCheck={canParticipate} onShareError={()=>setMessage("Could not share this comment.")}/>:null}{canParticipate && <div><input value={commentDrafts[post.id] || ""} maxLength={1000} onChange={e => setCommentDrafts(old => ({ ...old, [post.id]: e.target.value }))} placeholder="Write a comment…" /><button className="btn" disabled={busy || !commentDrafts[post.id]?.trim()} onClick={() => void comment(post.id)}>Send</button></div>}</div>
      </article>) : <section className="dashboard-card hc-feed-empty hc-feed-shared-empty"><span className="eyebrow">CLUB FAN GROUPS</span><h2>{canParticipate ? `No posts yet — be the first to post for ${teamName}.` : "No posts yet"}</h2><p className="muted">Posts from {teamName} fans will appear here.</p>{canParticipate && <button type="button" className="btn" onClick={() => document.getElementById("fan-group-post-body")?.focus()}>Be the first to post</button>}</section>}</section>
    </>}
    {isModerator && <section className="dashboard-card hc-feed-shared-card hc-team-fan-group-moderator"><div className="hc-team-fan-group-mod-head"><div><p className="eyebrow">MODERATION</p><h2>Moderator panel</h2></div><span className="muted">Membership: Open to all fans</span></div>

      <div><h3>Members ({members.length})</h3>{members.map(m => <div className="hc-team-fan-group-member-row" key={m.user_id}><span>{m.display_name || "Fan"}{m.moderator_type ? " · " + m.moderator_type.replaceAll("_", " ") : ""}</span>{!m.moderator_type && <button className="hc-feed-action-pill" onClick={() => void act("appoint_co_moderator", { user_id: m.user_id })}>Make co-moderator</button>}{m.moderator_type === "fan_co_moderator" && <button className="hc-feed-action-pill" onClick={() => void act("remove_co_moderator", { user_id: m.user_id })}>Remove moderator</button>}<button className="hc-feed-action-pill" onClick={() => void act("remove_member", { user_id: m.user_id })}>Remove member</button></div>)}</div>
    </section>}
    {removal?.owner===user?.id&&removal?.team===teamId&&isModerator&&<DestructiveActionDialog
      title="Remove this post?" body="The post will no longer be visible in this club fan group."
      cancelLabel="Keep post" actionLabel="Remove post" busyLabel="Removing…" busy={busy}
      onCancel={()=>setRemoval(null)} onConfirm={()=>{
        if(busy||removalLock.current||!posts.some(post=>post.id===removal.postId))return;
        removalLock.current=true;
        void act("remove_post",{post_id:removal.postId}).finally(()=>{removalLock.current=false;setRemoval(value=>value===removal?null:value);});
      }}/>}
    {message && <p className="hc-feed-message" role="status">{message}</p>}
  </div></main></PageShell>;
}
