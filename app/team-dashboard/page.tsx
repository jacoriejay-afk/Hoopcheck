"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import PremiumClubOverview from "../../components/PremiumClubOverview";
import HoopLoading from "../../components/HoopLoading";
import TeamOfficialPrivateImage from "../../components/TeamOfficialPrivateImage";
import VerifiedClubRoster from "../../components/VerifiedClubRoster";
import ClubReviewAlertPreference from "../../components/ClubReviewAlertPreference";
import ArenaClubSetup from "../../components/ArenaClubSetup";
import VerifiedAccountBoundary from "../../components/VerifiedAccountBoundary";

type Team = { id: string; name: string; country: string | null; city: string | null };
const DIRECTORY_ACCEPTED=process.env.NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED==="true";
type Claim = { team_directory?:"men"|"women"; id: string; entity_id: string; status: "pending" | "approved" | "rejected"; created_at: string };
type GroupPulse = { memberCount: number | null; pendingRequests: number | null; openReports: number | null; latestPost: string | null };
type Post = { id: string; team_id: string; author_id: string; body: string; image_url: string | null; created_at: string; status: string };

export default function TeamDashboardPage() {
  const [userId, setUserId] = useState("");
  const [clubAdmin,setClubAdmin]=useState(false);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [teamId, setTeamId] = useState("");
  const [groupPulse, setGroupPulse] = useState<GroupPulse | null>(null);
  const [body, setBody] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async (uid: string) => {
    let query=supabase.from("profile_claim_requests").select("id,entity_id,status,created_at"+(DIRECTORY_ACCEPTED?",team_directory":"")).eq("requester_id",uid).eq("entity_type","team");
    if(DIRECTORY_ACCEPTED)query=query.eq("team_directory","men");
    const {data:claimRows,error}=await query.order("created_at",{ascending:false}).limit(100);
    if (error) { setMessage("Your team claim status could not be loaded."); return; }
    const rows = (claimRows || []) as unknown as Claim[];
    setClaims(rows);
    let approvedIds = Array.from(new Set(rows.filter(c => c.status === "approved").map(c => c.entity_id)));
    if(process.env.NEXT_PUBLIC_TEAM_HQ_CAPABILITIES_ACCEPTED==="true"){
      const {data,error}=await supabase.rpc("team_hq_delegated_clubs");
      if(error||!Array.isArray(data)){setTeams([]);setPosts([]);setTeamId("");setMessage("Club authorization unavailable.");return;}
      approvedIds=Array.from(new Set(data.map((x:{club_id:string})=>x.club_id).filter((x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f-]{36}$/i.test(x))));
    }
    if (!approvedIds.length) { setTeams([]); setPosts([]); setTeamId(""); return; }
    const { data: teamRows } = await supabase.from("teams").select("id,name,country,city").in("id", approvedIds).order("name");
    const list = (teamRows || []) as Team[];
    setTeams(list);
    setTeamId(current => list.some(t => t.id === current) ? current : list[0]?.id || "");
    const { data: postRows } = await (supabase as any).from("team_fanfeed_posts")
      .select("id,team_id,author_id,body,image_url,created_at,status").in("team_id", approvedIds)
      .eq("author_id", uid).order("created_at", { ascending: false }).limit(100);
    setPosts((postRows || []) as Post[]);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { window.location.href = "/login"; return; }
      const { data: profile, error: profileError } = await supabase.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
      if (!active) return;
      if (profileError || !profile || !["coach", "manager", "club_admin", "admin"].includes(profile.account_type)) { window.location.replace("/dashboard"); return; }
      setUserId(user.id);
      setClubAdmin(profile.account_type==="club_admin");
      await load(user.id);
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [load]);

  useEffect(() => {
    let active = true;
    setGroupPulse(null);
    if (!teamId || !userId || !teams.some(team => team.id === teamId)) return;
    void (async () => {
      // Read only the selected, approved club; RLS protects moderation data.
      const [group, requests, reports, latest] = await Promise.all([
        supabase.rpc("get_team_fan_group_summary", { p_team_id: teamId }),
        supabase.from("team_fan_group_join_requests").select("id", { count: "exact", head: true }).eq("team_id", teamId).eq("status", "pending"),
        supabase.from("team_fan_group_reports").select("id", { count: "exact", head: true }).eq("team_id", teamId).eq("status", "open"),
        supabase.from("team_fan_group_posts").select("body").eq("team_id", teamId).eq("status", "published").order("created_at", { ascending: false }).limit(1),
      ]);
      if (!active) return;
      const summary = Array.isArray(group.data) ? group.data[0] : null;
      setGroupPulse({
        memberCount: group.error ? null : Number(summary?.member_count ?? 0),
        pendingRequests: requests.error ? null : requests.count ?? 0,
        openReports: reports.error ? null : reports.count ?? 0,
        latestPost: latest.error ? null : latest.data?.[0]?.body ?? null,
      });
    })();
    return () => { active = false; };
  }, [teamId, userId, teams]);

  async function publish() {
    if (!userId || !teamId || !body.trim() || posting) return;
    setPosting(true); setMessage("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user.id !== userId || !session.access_token) throw Error("Your session changed. Refresh before posting.");
      const form = new FormData();
      form.set("directory", "men");
      form.set("team_id", teamId);
      form.set("body", body.trim());
      if (image) form.set("image", image);
      const response = await fetch("/api/team-fanfeed", {
        method: "POST",
        headers: { Authorization: "Bearer " + session?.access_token },
        body: form,
      });
      const result = await response.json();
      if (!response.ok || !result.allowed) throw new Error(result.message || "Your update could not be published.");
      setBody(""); setImage(null);
      setMessage("Your official team update is live on FanFeed.");
      await load(userId);
    } catch (error: any) {
      setMessage(error?.message || "Your update could not be published.");
    } finally {
      setPosting(false);
    }
  }

  async function remove(post: Post) {
    if (!window.confirm("Delete this official team update?")) return;
    const {data:{session},error:sessionError}=await supabase.auth.getSession();
    if (sessionError || !session || session.user.id!==userId || post.author_id!==userId || !teams.some(team=>team.id===post.team_id)) {
      setMessage("Club authorization changed. Refresh this page.");
      return;
    }
    const { data, error } = await (supabase as any).from("team_fanfeed_posts")
      .delete().eq("id", post.id).eq("team_id", post.team_id).eq("author_id", userId)
      .select("id,team_id").setHeader("Authorization","Bearer "+session.access_token).maybeSingle();
    if (error || data?.id!==post.id || data?.team_id!==post.team_id) setMessage("The update could not be deleted.");
    else { setPosts(current => current.filter(p => p.id !== post.id)); setMessage("Official update deleted."); }
  }

  if (loading) return <main className="page-shell"><div className="page-container"><HoopLoading label="Loading team dashboard..." /></div></main>;

  const approvedCount = claims.filter(c => c.status === "approved").length;
  const pendingCount = claims.filter(c => c.status === "pending").length;

  return <main className="page-shell hc-role-hq hc-unified-pro"><div className="page-container">
    <section className="hero-card">
      <p className="eyebrow">HOOPCHECK · TEAM PARTNERSHIPS</p>
      <h1>Team HQ</h1>
      <p className="muted">Manage your claimed team profile and publish official updates for supporters.</p>
      {process.env.NEXT_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true"&&<Link className="btn" href="/team-dashboard/staff">Manage club staff</Link>}
    </section>
    {process.env.NEXT_PUBLIC_HOOPCHECK_PREMIUM_CLUB_OVERVIEW==="true"&&clubAdmin&&userId?<VerifiedAccountBoundary><PremiumClubOverview key={userId} owner={userId}/></VerifiedAccountBoundary>:null}
    {message && <p className="hc-claim-message" role="status">{message}</p>}
    {approvedCount > 0 && <>
      <section className="dashboard-card" aria-label="Club command center" style={{ marginTop: 12 }}>
        <p className="eyebrow">CLUB COMMAND CENTER</p>
        <h2>What needs you</h2>
        {teams.length > 1 && <label className="hc-claim-field">Your club
          <select value={teamId} onChange={event => setTeamId(event.target.value)}>
            {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>}
        <p className="muted">{teams.find(team => team.id === teamId)?.name} · Verified club representative</p>
        {groupPulse && <div className="hc-team-profile-stats">
          {groupPulse.memberCount !== null && <div className="hc-team-profile-stat"><strong>{groupPulse.memberCount}</strong><small>Fan group members</small></div>}
          {groupPulse.pendingRequests !== null && <div className="hc-team-profile-stat"><strong>{groupPulse.pendingRequests}</strong><small>Join requests</small></div>}
          {groupPulse.openReports !== null && <div className="hc-team-profile-stat"><strong>{groupPulse.openReports}</strong><small>Open reports</small></div>}
        </div>}
        {groupPulse && ((groupPulse.pendingRequests ?? 0) > 0 || (groupPulse.openReports ?? 0) > 0) ?
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            {(groupPulse.openReports ?? 0) > 0 && <Link className="btn" href={"/team-hub/groups/" + teamId}>{groupPulse.openReports} reported group post{groupPulse.openReports === 1 ? "" : "s"} · Review now</Link>}
            {(groupPulse.pendingRequests ?? 0) > 0 && <Link className="btn" href={"/team-hub/groups/" + teamId}>{groupPulse.pendingRequests} pending join request{groupPulse.pendingRequests === 1 ? "" : "s"} · Review now</Link>}
          </div> :
          <p className="muted">{groupPulse ? "No outstanding fan-group moderation tasks." : "Loading club activity…"}</p>}
        {groupPulse?.latestPost && <div style={{ marginTop: 12 }}><h3>Latest fan-group post</h3><p>{groupPulse.latestPost}</p></div>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 12 }}>
          <Link href={"/team-hub/groups/" + teamId} className="btn">Open fan group</Link>
          {(process.env.NEXT_PUBLIC_HOOPDATA_MANAGER_PREVIEW_ENABLED==="true"||process.env.NEXT_PUBLIC_HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true")&&teamId?<Link href={`/team-dashboard/game-submissions?teamId=${encodeURIComponent(teamId)}`} className="btn dark" prefetch={false}>Submit schedule or result</Link>:null}
          <Link href={"/teams/" + teamId + "#reviews"} className="btn dark">Read club reviews</Link>
        </div>
      </section>
    </>}

    {approvedCount>0&&teamId&&<VerifiedClubRoster kind="club" teamId={teamId}/>}
    {DIRECTORY_ACCEPTED&&process.env.NEXT_PUBLIC_TEAM_HQ_REVIEW_ALERTS_ACCEPTED==="true"&&userId&&teamId&&claims.some(c=>c.status==="approved"&&c.entity_id===teamId&&c.team_directory==="men")&&<ClubReviewAlertPreference key={userId+":"+teamId} owner={userId} teamId={teamId}/>}
    {approvedCount>0&&teamId&&userId&&teams.some(team=>team.id===teamId)&&<VerifiedAccountBoundary><ArenaClubSetup owner={userId} teamId={teamId}/></VerifiedAccountBoundary>}
    {!approvedCount ? <section className="dashboard-card" style={{ marginTop: 18 }}>
      <h2>{pendingCount ? "Your claim is under review" : "Represent a basketball team?"}</h2>
      <p className="muted">{pendingCount ? "HoopCheck is reviewing your organization evidence. Team publishing unlocks after approval." : "Find your club in the directory and submit an official team profile claim. Once approved, you can publish official FanFeed updates."}</p>
      <Link className="btn" href="/teams">Find your team</Link>
      {pendingCount > 0 && <p className="muted" style={{ marginTop: 12 }}>{pendingCount} pending claim{pendingCount === 1 ? "" : "s"}</p>}
    </section> : <>
      <section className="dashboard-card" style={{ marginTop: 18, padding: 20 }}>
        <p className="eyebrow">OFFICIAL TEAM FANFEED</p>
        <h2>Publish an update</h2>
        <label className="hc-claim-field">Team<select value={teamId} onChange={e => setTeamId(e.target.value)}>{teams.map(team => <option key={team.id} value={team.id}>{team.name} · {[team.city, team.country].filter(Boolean).join(", ")}</option>)}</select></label>
        <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={1000} rows={5} placeholder="Share an official announcement, roster update, game information, or club news…" style={{ width: "100%", marginTop: 12 }} />
        <label className="hc-claim-field" style={{ display: "block", marginTop: 12 }}>Attach a team photo (optional)\n          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const selected = e.target.files?.[0] || null; if (selected && selected.size > 4 * 1024 * 1024) { setImage(null); setMessage("Team photos must be 4 MB or smaller."); e.target.value = ""; return; } setImage(selected); setMessage(""); }} />\n        </label>
        <small className="muted">JPG, PNG, or WebP · Maximum 4 MB · Images are safety-screened before publication.</small>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
          <small className="muted">{body.length}/1000 · Published updates are labelled as official team communications.</small>
          <button className="btn" disabled={posting || !teamId || !body.trim()} onClick={() => void publish()}>{posting ? "Publishing…" : "Publish to FanFeed"}</button>
        </div>
      </section>
      <section style={{ marginTop: 22 }}>
        <div className="section-heading"><div><p className="eyebrow">YOUR ORGANIZATIONS</p><h2>Claimed team profiles</h2></div></div>
        <div style={{ display: "grid", gap: 12 }}>{teams.map(team => <article className="dashboard-card" key={team.id} style={{ padding: 18 }}>
          <h3>{team.name}</h3><p className="muted">{[team.city, team.country].filter(Boolean).join(", ")}</p>
          <div className="actions"><Link href={"/teams/" + team.id} className="btn">View public profile</Link><Link href={"/team-hub/groups/" + team.id} className="btn dark">Moderate fan group</Link><Link href={"/teams/" + team.id + "#reviews"} className="btn">View team reviews</Link></div>
        </article>)}</div>
      </section>
      <section style={{ marginTop: 22 }}>
        <div className="section-heading"><div><p className="eyebrow">PUBLISHED BY YOUR TEAM</p><h2>Manage official updates</h2></div></div>
        <div style={{ display: "grid", gap: 12 }}>{posts.map(post => <article className="dashboard-card" key={post.id} style={{ padding: 18 }}>
          {post.image_url && <TeamOfficialPrivateImage postId={post.id} reference={post.image_url} alt="Official team update" />}<p style={{ whiteSpace: "pre-wrap" }}>{post.body}</p><small className="muted">{new Date(post.created_at).toLocaleString()}</small>
          <div style={{ marginTop: 12 }}><button className="btn dark" onClick={() => void remove(post)}>Delete update</button></div>
        </article>)}{!posts.length && <p className="muted">Your official FanFeed updates will appear here.</p>}</div>
      </section>
    </>}
  </div></main>;
}
