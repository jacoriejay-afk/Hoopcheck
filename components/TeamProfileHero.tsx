"use client";

import FollowButton from "./FollowButton";
import DirectoryCorrectionLink from "./DirectoryCorrectionLink";
import TeamLogo from "./TeamLogo";
import { countryFlag } from "../lib/countryFlag";

type TeamProfileHeroProps = {
  teamId: string;
  name: string;
  country?: string | null;
  city?: string | null;
  leagueName?: string | null;
  logoUrl?: string | null;
  logoBg?: "transparent" | "light" | "dark" | null;
  coverUrl?: string | null;
  level?: string | null;
  seasonLabel?: string | null;
  gender?: "mens" | "womens";
  claimed?: boolean;
  reviewCount: number;
  followerCount: number;
  trustScore?: { score: number | null; explanation?: string; reviewCount?: number; verifiedReviewCount?: number } | null;
  className?: string;
  onFollowerCountChange?: (count: number) => void;
  onOpenFanGroup?: () => void;
};

export default function TeamProfileHero({
  teamId, name, country, city, leagueName, logoUrl, logoBg, coverUrl,
  level, seasonLabel, gender = "mens", claimed = false, className = "", onFollowerCountChange, onOpenFanGroup,
}: TeamProfileHeroProps) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const accent = gender === "womens" ? "#f472b6" : "#f97316";
  return (
    <section
      className={`hc-team-look-hero ${className}`}
      id="overview"
      aria-labelledby="hc-team-profile-title"
      style={{
        position: "relative", overflow: "hidden", isolation: "isolate",
        borderRadius: 24, border: "1px solid rgba(255,255,255,.16)", padding: "clamp(16px, 3vw, 36px)",
        color: "#fff", background: `linear-gradient(125deg, #111827, ${gender === "womens" ? "#4b1538" : "#54240e"} 65%, #10131a)`, backgroundColor: "#111827",
        minHeight: 220,
      }}
    >
      {coverUrl ? <div aria-hidden="true" style={{position:"absolute",inset:0,zIndex:-2,backgroundImage:`url("${coverUrl.replace(/"/g, "%22")}")`,backgroundSize:"cover",backgroundPosition:"center"}} /> : null}
      <div aria-hidden="true" style={{position:"absolute",inset:0,zIndex:-1,background:"linear-gradient(90deg,rgba(4,8,16,.94),rgba(4,8,16,.72) 65%,rgba(4,8,16,.58))"}} />
      <svg className="hc-remodel-team-court" viewBox="0 0 240 240" fill="none" aria-hidden="true"><circle cx="120" cy="120" r="104"/><path d="M16 120h208M120 16v208"/><ellipse cx="120" cy="120" rx="48" ry="104"/></svg>
      {!coverUrl ? <span aria-hidden="true" style={{position:"absolute",right:0,bottom:-75,maxWidth:"100%",overflow:"hidden",whiteSpace:"nowrap",textAlign:"right",fontSize:"clamp(150px,30vw,320px)",fontWeight:900,opacity:.07,lineHeight:1,pointerEvents:"none"}}>{initials}</span> : null}
      <div style={{display:"flex",alignItems:"center",gap:"clamp(12px, 2vw, 20px)",flexWrap:"wrap"}}>
        <div style={{padding:12,borderRadius:20,background:"rgba(255,255,255,.1)",border:"1px solid rgba(255,255,255,.2)"}}>
          <TeamLogo name={name} logoUrl={logoUrl} logoBg={logoBg} size={88} className="hc-team-profile-logo" />
        </div>
        <div style={{flex:"1 1 180px",minWidth:0,backgroundColor:"#111827",borderRadius:16,padding:12}}>
          <p className="hc-team-hero-kicker" style={{fontSize:11,fontWeight:800,letterSpacing:2,color:"#f9d2b5",marginBottom:8}}><span style={{color:"#ffe2cf"}}>{claimed ? "OFFICIAL CLUB PROFILE" : "CLUB PROFILE"}</span></p>
          <h1 id="hc-team-profile-title" style={{fontSize:"clamp(26px,4.5vw,52px)",fontWeight:900,lineHeight:1.1,letterSpacing:"-.035em",overflowWrap:"anywhere",color:"#fff",margin:"0 0 12px"}}>{name}{claimed ? <span aria-label="Verified club" title="Verified club" style={{color:accent,marginLeft:10}}>✓</span> : null}</h1>
          <p className="hc-team-hero-location" style={{color:"#e5e7eb",margin:0}}>{countryFlag(country)} {[city,country].filter(Boolean).join(", ") || "Location not listed"}</p>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:16}}>
            {[gender === "womens" ? "Women's" : "Men's",level,leagueName,seasonLabel ? `Season ${seasonLabel}` : null].filter(Boolean).map(value=><span key={value} className="hc-team-hero-chip" style={{fontSize:12,padding:"6px 11px",maxWidth:"100%",overflowWrap:"anywhere",borderRadius:999,background:"rgba(255,255,255,.12)",border:"1px solid rgba(255,255,255,.18)",color:"#fff"}}>{value}</span>)}
          </div>
        </div>
      </div>
      <div className="hc-team-hero-actions" style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap",marginTop:16}}>
        <DirectoryCorrectionLink kind={gender==="womens"?"womens":"teams"} id={teamId}/>
        <FollowButton targetType="team" targetId={teamId} variant="club" showCount={false} showNotifications={false} onCountChange={onFollowerCountChange} />
        <a className="btn hc-team-hero-fan-link" href="#fan-hq" onClick={onOpenFanGroup} style={{display:"inline-flex",alignItems:"center",justifyContent:"center",minHeight:44,padding:"11px 18px",borderRadius:12,background:accent,color:"var(--hc-button-primary-fg)",fontWeight:800,textDecoration:"none"}} aria-label={"Open " + name + " official club fan group"}>Club Fan Group</a>
      </div>
    </section>
  );
}
