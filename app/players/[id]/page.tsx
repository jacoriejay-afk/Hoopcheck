"use client";
import {HoopChatMessageLink} from "../../../components/HoopChatDirectMessages";

import ShareCardButton from "../../../components/ShareCardButton";

import { PublicPremiumBadge } from "../../../components/PremiumBadgeCase";

import { readOwnProfile } from "../../../lib/read-own-profile";
import { getEffectiveMembership } from "../../../lib/billing/client-membership";


import { useEffect, useState } from "react";
import Link from "next/link";
import HoopLoading from "../../../components/HoopLoading";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import {followAccountsEnabled,useAccountView} from "../../../lib/follow-account-web";
import LockedFollowProfile from "../../../components/LockedFollowProfile";
import FollowButton from "../../../components/FollowButton";
import PlayerContactButton from "../../../components/PlayerContactButton";
import FoundingMemberBadge from "../../../components/FoundingMemberBadge";
import Surface from "../../../components/Surface";
import SocialProfileHeader from "../../../components/SocialProfileHeader";
import ProfileCourtPosts from "../../../components/ProfileCourtPosts";
import SocialProfileStats from "../../../components/SocialProfileStats";
import { VerifiedBadge } from "../../../components/HoopCheckUI";
import PlayerAchievements from "../../../components/PlayerAchievements";
import PlayerPublishedHighlights from "../../../components/PlayerPublishedHighlights";
import PlayerJourney from "../../../components/PlayerJourney";
import PlayerProfileCompletionCard from "../../../components/PlayerProfileCompletionCard";
import { getHoopCheckEntitlements } from "../../../lib/membership-tier";
import type { PlayerProfileCompletionRecord } from "../../../lib/player-profile-completion";

type Player = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  country: string | null;
  bio: string | null;
  player_position: string | null;
  years_pro: number | null;
  current_country: string | null;
  current_country_public?: boolean;
  current_team: string | null;
  player_verified: boolean;
  player_verified_at: string | null;
};

export default function PlayerProfilePage() {
  const params = useParams<{ id: string }>();
  const followView=useAccountView(params.id);
  const [loadedOwner,setLoadedOwner]=useState<string|null|undefined>(undefined);
  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportMessage, setReportMessage] = useState("");
  const [isOwnProfile, setIsOwnProfile] = useState(false);
  const [ownCompletionProfile, setOwnCompletionProfile] = useState<PlayerProfileCompletionRecord | null>(null);
  const [countryPublic, setCountryPublic] = useState(false);
  const [canManageJourney, setCanManageJourney] = useState(false);
  const [careerShareOwner,setCareerShareOwner]=useState<string|null>(null);
  const [viewerType, setViewerType] = useState("");
  const [connectionAccepted, setConnectionAccepted] = useState(false);
  const [showPosts,setShowPosts]=useState(false);
  useEffect(()=>{
    const sync=()=>setShowPosts(window.location.hash==="#profile-posts");
    sync();window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[params.id]);

  useEffect(() => {
    if(followAccountsEnabled&&!followView.value)return;
    let active=true;
    setLoadedOwner(undefined);
    setCareerShareOwner(null);
    setPlayer(null);setLoading(true);
    async function load() {
      const {data:{session}}=await supabase.auth.getSession();
      const user=session?.user;
      if(!active||(followAccountsEnabled&&(user?.id??null)!==followView.value?.owner))return;
      let currentViewerType = "";
      if(user){
        const {data:viewerProfile,error:viewerError}=await supabase.from("profiles").select("account_type").eq("id",user.id).maybeSingle();
        if(!active)return;
        if(viewerError || !viewerProfile || viewerProfile.account_type==="fan"){window.location.replace("/dashboard");return;}
        currentViewerType = viewerProfile.account_type || "";
        setViewerType(currentViewerType);
      }

      const { data, error } = await supabase
        .rpc("get_public_player_profile", { p_user_id: params.id });

      if(!active)return;
      if (!error && data?.[0]) {
        setPlayer(data[0]);
        const { data: countryVisibility } = await supabase.rpc("is_player_country_public", { p_user_id: params.id });
        if(!active)return;
        setCountryPublic(countryVisibility === true);
        setLoading(false);
      } else if (user?.id === params.id) {
        // Owners can always open their own player profile, even if they keep it private.
        const { data: own } = await readOwnProfile<{
          id: string; display_name: string | null; avatar_url: string | null;
          country: string | null; bio: string | null; position: string | null;
          years_pro: number | null; current_country: string | null;
          current_country_public: boolean | null; current_team: string | null;
          player_verified: boolean | null; player_verified_at: string | null;
          account_type: string;
        }>(params.id, "id,display_name,avatar_url,country,bio,position,years_pro,current_country,current_country_public,current_team,player_verified,player_verified_at,account_type");
        if(!active)return;
        if (own?.account_type === "player") {
          setCountryPublic(Boolean(own.current_country_public));
          setPlayer({
            id: own.id,
            display_name: own.display_name,
            avatar_url: own.avatar_url,
            country: own.country,
            bio: own.bio,
            player_position: own.position,
            years_pro: own.years_pro,
            current_country: own.current_country,
            current_country_public: Boolean(own.current_country_public),
            current_team: own.current_team,
            player_verified: Boolean(own.player_verified),
            player_verified_at: own.player_verified_at,
          });
          setLoading(false);
        }
      }

      if(user){
        setIsOwnProfile(user.id===params.id);
        if (user.id === params.id) {
          const [{ data: ownProfile }, { data: ownSubscription, error: membershipError }] = await Promise.all([
            readOwnProfile<PlayerProfileCompletionRecord>(user.id, "id,account_type,avatar_url,position,current_team,free_agent,current_country,favorite_leagues,height,bio,hometown,profile_visibility"),
            getEffectiveMembership(user.id),
          ]);
          if(!active)return;
          setOwnCompletionProfile(ownProfile as PlayerProfileCompletionRecord | null);
          const entitlements = getHoopCheckEntitlements({ accountType: ownProfile?.account_type, subscription: ownSubscription });
          setCanManageJourney(entitlements.canUseProPassport);
          if(!membershipError&&ownProfile?.id===user.id&&ownProfile.account_type==="player"&&entitlements.canWriteHoopFeed)setCareerShareOwner(user.id);
        }
        if(user.id!==params.id && currentViewerType==="player"){
          const {data:r}=await supabase.from("player_contact_requests").select("id").eq("player_id",params.id).eq("requester_id",user.id).eq("status","accepted").maybeSingle();
          if(!active)return;
          setConnectionAccepted(!!r);
        }
      }
      if(active){setLoadedOwner(user?.id??null);setLoading(false);}
    }

    if (params.id) load();
    return ()=>{active=false;};
  }, [params.id,followAccountsEnabled?followView.value?.owner:undefined]);


  async function reportProfile(){
    const reason=window.prompt("Why are you reporting this profile?");
    if(!reason?.trim()) return;
    const {data:{session}}=await supabase.auth.getSession();
    if(!session) { window.location.href="/login"; return; }
    const res=await fetch("/api/profile-reports",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({profileId:player?.id,reason})});
    const body=await res.json().catch(()=>({})); setReportMessage(res.ok?"Report submitted for review.":(body.error||"Unable to submit report."));
  }

  if ((!followAccountsEnabled&&loading)||(followAccountsEnabled&&(followView.loading||Boolean(followView.value&&(loading||loadedOwner!==followView.value.owner))))) {
    return <main className="page-shell"><div className="page-container"><HoopLoading label="Loading player profile..." /></div></main>;
  }

  if (!player || (followAccountsEnabled&&(player.id!==params.id||!followView.value))) {
    return (
      <main className="page-shell">
        <div className="page-container">
          <section className="hero-card">
            <div>
              <p className="eyebrow">PLAYER PROFILE</p>
              <h1>Profile unavailable</h1>
              <p className="muted">This player profile is private or does not exist.</p>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if(followAccountsEnabled&&followView.value&&!followView.value.content_allowed){
    return <LockedFollowProfile id={player.id} role="player" name={player.display_name} avatar={player.avatar_url} bio={player.bio}
      detail={[player.player_position,player.current_team].filter(Boolean).join(" · ")} view={followView.value}/>;
  }
  return (
    <main className="page-shell player-profile-page">
      <div className="page-container">
        <SocialProfileHeader rewardProfileId={player.id} name={player.display_name || "HoopCheck Player"} avatarUrl={player.avatar_url}
          badge={player.player_verified && <VerifiedBadge label="Verified professional player" celebrate />}
          actions={isOwnProfile ? <Link href="/account#profile-editor" className="btn">Edit profile</Link>
            : <><FollowButton targetType="player" targetId={player.id} showCount={false} showNotifications={false} />
              <PlayerContactButton playerId={player.id} /><HoopChatMessageLink peer={player.id}/></>}>
          <p className="hc-social-handle">{[player.player_position, player.current_team, (isOwnProfile || countryPublic) && player.current_country].filter(Boolean).join(" · ")}</p>
          {player.id===params.id&&<ShareCardButton key={player.id} kind="player" id={player.id}/>}
          <FoundingMemberBadge userId={player.id} publicProfile={!isOwnProfile} />
          <SocialProfileStats userId={player.id} isOwn={isOwnProfile} followTarget={{ type: "player", id: player.id }} linkFollowers />
          {player.id===params.id&&<PublicPremiumBadge profileId={player.id} />}
        </SocialProfileHeader>
        <nav className="hc-social-profile-nav" aria-label="Profile sections">
          <a href="#profile-posts" aria-current={showPosts?"location":undefined} onClick={()=>setShowPosts(true)}>Posts</a>
          <a href="#career-passport" aria-current={!showPosts?"location":undefined} onClick={()=>setShowPosts(false)}>Career Passport</a>
        </nav>
        {showPosts?<div id="profile-posts"><ProfileCourtPosts key={player.id} profileId={player.id}/></div>:<div id="career-passport">
        {isOwnProfile && ownCompletionProfile && <PlayerProfileCompletionCard profile={ownCompletionProfile} />}

        {viewerType === "player" && !isOwnProfile && !connectionAccepted ? (
          <Surface as="section" className="hc-player-profile-detail">
            <h2>Player connection required</h2>
            <p>Connect with this player to view their career profile.</p>
          </Surface>
        ) : (
          <>
            {(player.bio || player.years_pro != null || player.country) && <Surface as="section" className="hc-player-profile-detail">
              <h2>About</h2>
              {(player.years_pro != null || player.country) && <dl>
                {player.years_pro != null && <div><dt>Seasons pro</dt><dd>{player.years_pro}</dd></div>}
                {player.country && <div><dt>Country</dt><dd>{player.country}</dd></div>}
              </dl>}
              {player.bio && <p>{player.bio}</p>}
            </Surface>}
            {process.env.NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED==="true" && player.id===params.id && <PlayerPublishedHighlights playerId={player.id} />}
            {process.env.NEXT_PUBLIC_HOOPCHECK_PLAYER_ACHIEVEMENTS_ENABLED==="true" && player.id===params.id && <PlayerAchievements player={player.id} ownerView={isOwnProfile}/>}
            <PlayerJourney playerId={player.id} playerName={player.display_name || "HoopCheck Player"} verifiedPlayer={player.player_verified === true} isOwnProfile={isOwnProfile} canManage={isOwnProfile && canManageJourney} canShareCareer={isOwnProfile&&careerShareOwner===player.id} />
          </>
        )}
        </div>}
        {!isOwnProfile && <footer className="hc-player-profile-footer">
          <Link href="/players">Browse players</Link>
          <button type="button" onClick={reportProfile}>Report profile</button>
          {reportMessage && <p role="status">{reportMessage}</p>}
        </footer>}
      </div>
    </main>
  );
}
