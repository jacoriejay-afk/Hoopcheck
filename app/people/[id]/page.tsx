"use client";
import {useEffect} from "react";
import Link from "next/link";
import {useParams} from "next/navigation";
import {useAuthState} from "../../../components/AuthProvider";
import {useLanguage} from "../../../components/LanguageProvider";
import FollowButton from "../../../components/FollowButton";
import HoopLoading from "../../../components/HoopLoading";
import {supabase,supabaseUrl} from "../../../lib/supabase";
import {FOLLOW_ACCOUNT_CHANGED,followAccountsEnabled} from "../../../lib/follow-account-web";
import {peopleText} from "../../../lib/mobile-copy/people-copy";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import {personLabel} from "../../../lib/social/people-contract";
import {usePersonCard} from "../../../lib/social/use-people";
export default function SocialPersonPage(){
 const params=useParams<{id:string}>(),id=typeof params.id==="string"?params.id:"";
 const {userId,signedIn}=useAuthState(),{language,formatNumber,t}=useLanguage();
 const enabled=process.env.NEXT_PUBLIC_HOOPCHECK_PEOPLE_DISCOVERY_ENABLED==="true";
 const {result,loading,refresh}=usePersonCard(supabase,userId,id,enabled&&signedIn,supabaseUrl);
 useEffect(()=>{
  if(!enabled||!signedIn)return;
  // Never carry a cached card between sign-in, focus and follow changes.
  const onVisibility=()=>{if(document.visibilityState==="visible")refresh();};
  window.addEventListener(FOLLOW_ACCOUNT_CHANGED,refresh);window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",onVisibility);
  return()=>{window.removeEventListener(FOLLOW_ACCOUNT_CHANGED,refresh);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",onVisibility);};
 },[enabled,signedIn,refresh]);
 const title=peopleText(language,"profile");
 const unavailable=followPrivacyText(language,"unavailable");
 return <main className="page-shell" dir={language==="ar"||language==="he"?"rtl":"ltr"}><div className="page-container">
  <nav className="actions"><Link href="/search" className="btn dark" prefetch={false}>{t("search")}</Link></nav>
  <section className="hero-card">
   <p className="eyebrow">{title}</p>
   {loading?<HoopLoading variant="inline" label={followPrivacyText(language,"loading")}/>:result?.status!=="ok"?<div role="status"><h1>{unavailable}</h1>{enabled&&signedIn?<button type="button" className="btn dark" onClick={refresh}>{followPrivacyText(language,"retry")}</button>:null}</div>:<>
    {result.person.avatar?<img src={result.person.avatar} className="hc-connection-avatar" alt="" referrerPolicy="no-referrer"/>:null}
    <h1>{personLabel(result.person)}</h1>
    {result.person.username&&result.person.name?<p className="muted">@{result.person.username}</p>:null}
    <p>{peopleText(language,result.person.role)}</p>
    {result.follow_view?.posts_count!=null?<p>{formatNumber(result.follow_view.posts_count)} {followPrivacyText(language,"posts")}</p>:null}
    {result.follow_view?.followers_count!=null?<p>{t("followerCount").replace("{count}",formatNumber(result.follow_view.followers_count))}</p>:null}
    {result.follow_view?.following_count!=null?<p>{t("followingCount").replace("{count}",formatNumber(result.follow_view.following_count))}</p>:null}
    {userId!==id&&result.follow_view&&followAccountsEnabled?<FollowButton targetType={result.person.role==="player"?"player":result.person.role==="fan"?"fan":"account"} targetId={id} showCount={false} showNotifications={false}/>:null}
    {result.locked?<p role="status">{result.mode==="private"&&result.follow_view?.relationship!=="following"?followPrivacyText(language,"lockNote"):peopleText(language,"restricted")}</p>:null}
    {result.player_directory?<Link href={"/players/"+id} prefetch={false} className="btn dark">{peopleText(language,"playerDirectory")}</Link>:null}
   </>}
  </section>
 </div></main>;
}
