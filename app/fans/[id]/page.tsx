"use client";

import { PublicPremiumBadge } from "../../../components/PremiumBadgeCase";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import {followAccountsEnabled,useAccountView} from "../../../lib/follow-account-web";
import LockedFollowProfile from "../../../components/LockedFollowProfile";
import FollowButton from "../../../components/FollowButton";
import FoundingMemberBadge from "../../../components/FoundingMemberBadge";
import FanConnectionButton from "../../../components/FanConnectionButton";
import HoopLoading from "../../../components/HoopLoading";
import { useLanguage } from "../../../components/LanguageProvider";
import { fanDirectoryCopy } from "../i18n";
import "../fans.css";

export default function FanProfilePage() {
  const params = useParams<{id:string}>();
  const followView=useAccountView(params.id);
  const { language } = useLanguage();
  const copy = fanDirectoryCopy(language);
  const [loadedOwner,setLoadedOwner]=useState<string|null|undefined>(undefined);
  const [fan,setFan] = useState<any>(null);
  const [loading,setLoading] = useState(true);

  useEffect(() => {
    if (!params.id || (followAccountsEnabled&&!followView.value)) return;
    let active = true;
    setLoading(true);setFan(null);setLoadedOwner(undefined);
    void (async () => {
      try {
        const before=followAccountsEnabled?await supabase.auth.getSession():null;
        if(before?.error||(followAccountsEnabled&&(before?.data.session?.user.id??null)!==followView.value?.owner))throw Error("Profile unavailable");
        const { data, error } = await supabase.from("profiles")
          .select("id,display_name,username,avatar_url,bio")
          .eq("id", params.id)
          .eq("account_type", "fan")
          .maybeSingle();
        if (error) throw error;
        if(followAccountsEnabled){const after=await supabase.auth.getSession();if(after.error||after.data.session?.access_token!==before?.data.session?.access_token)throw Error("Profile unavailable");}
        if (active){setFan(data);setLoadedOwner(before?.data.session?.user.id??null);}
      } catch (error) {
        console.error("Unable to load fan profile:", error);
        if (active) setFan(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [params.id,followAccountsEnabled?followView.value?.owner:undefined]);

  if ((!followAccountsEnabled&&loading)||(followAccountsEnabled&&(followView.loading||Boolean(followView.value&&(loading||(fan&&loadedOwner!==followView.value.owner)))))) return <main className="page-shell hc-fan-profile-page"><div className="page-container"><HoopLoading label={copy.profileLoading} /></div></main>;
  if (!fan || (followAccountsEnabled&&(fan.id!==params.id||!followView.value))) return <main className="page-shell hc-fan-profile-page"><div className="page-container"><section className="hero-card"><h1>{copy.unavailable}</h1><Link href="/fans" className="btn">{copy.back}</Link></section></div></main>;

  if(followAccountsEnabled&&followView.value&&!followView.value.content_allowed)return <LockedFollowProfile id={fan.id} role="fan" name={fan.display_name||fan.username} avatar={fan.avatar_url} bio={fan.bio} view={followView.value}/>;
  return <main className="page-shell hc-fan-profile-page"><div className="page-container">
    <section className="hc-fan-profile-hero">
      <div className="hc-fan-profile-avatar">{fan.avatar_url ? <img src={fan.avatar_url} alt=""/> : "F"}</div>
      <div className="hc-fan-profile-heading"><p className="eyebrow">{copy.profileKicker}</p><h1>{fan.display_name || fan.username || copy.fanFallback}</h1><p className="muted">@{fan.username || copy.handleFallback}</p>{fan.id===params.id?<FoundingMemberBadge key={fan.id} userId={fan.id} publicProfile />:null}</div>
    </section>
    <section className="dashboard-card hc-fan-profile-card" style={{marginTop:14}}>
      <p>{fan.bio || copy.bioFallback}</p>
      {fan.id===params.id&&<PublicPremiumBadge profileId={fan.id} />}
      <div className="hc-fan-profile-actions"><FollowButton targetType="fan" targetId={fan.id}/><FanConnectionButton fanId={fan.id}/></div>
    </section>
  </div></main>;
}
