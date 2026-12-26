"use client";
import {useLanguage} from "./LanguageProvider";
import FollowButton from "./FollowButton";
import {followPrivacyText} from "../lib/mobile-copy/follow-privacy-copy";
import type {parseAccountView} from "../lib/follow-account-web-contract";
export default function LockedFollowProfile({id,role,name,avatar,bio,detail,view}:{id:string;role:"player"|"fan"|"account";name:string|null;avatar?:string|null;bio?:string|null;detail?:string;view:ReturnType<typeof parseAccountView>}) {
  const {language,formatNumber,t}=useLanguage();
  return <main className="page-shell"><div className="page-container"><section className="hero-card">
    {avatar?<img className="hc-connection-avatar" src={avatar} alt=""/>:null}<h1>{name||"HoopCheck"}</h1>
    {detail&&<p>{detail}</p>}
    {view.posts_count!==null&&<p>{formatNumber(view.posts_count)} {followPrivacyText(language,"posts")}</p>}
    {view.followers_count!==null&&<p>{t("followerCount").replace("{count}",formatNumber(view.followers_count))}</p>}
    {view.following_count!==null&&<p>{formatNumber(view.following_count)} {t("followingCount")}</p>}
    {bio&&<p>{bio}</p>}
    <FollowButton targetId={id} targetType={role} showCount={false} showNotifications={false}/>
    <p role="status">{followPrivacyText(language,"lockedNote")}</p>
  </section></div></main>;
}
