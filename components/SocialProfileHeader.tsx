"use client";
import type { ReactNode } from "react";
import { useWebVolume01Display } from "./Volume01Rewards";
import { displayLabel,styleColor } from "../lib/rewards/volume01";
import Surface from "./Surface";

export const profileCovers = [
  { id: "court", label: "Court", color: "#ff790b" },
  { id: "rose", label: "Rose", color: "#ef77af" },
  { id: "violet", label: "Violet", color: "#9d89f5" },
  { id: "ocean", label: "Ocean", color: "#59b8cf" },
  { id: "forest", label: "Forest", color: "#2fa67b" },
  { id: "gold", label: "Gold", color: "#e5b84c" },
  { id: "midnight", label: "Midnight", color: "#5266b5" },
  { id: "coral", label: "Coral", color: "#ef745c" },
  { id: "ice", label: "Ice", color: "#8bd8f2" },
  { id: "sunset", label: "Sunset", color: "#ff9b4a" },
  { id: "graphite", label: "Graphite", color: "#687080" },
  { id: "neon", label: "Neon", color: "#b6e953" },
] as const;

export function profileCover(value: unknown) {
  return profileCovers.find(cover => cover.id === value)?.id ?? "court";
}

export default function SocialProfileHeader({
  name, handle, avatarUrl, cover = "court", coverPhoto, badge, actions, children, rewardProfileId,
}: {
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
  cover?: ReturnType<typeof profileCover>;
  coverPhoto?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  rewardProfileId?: string;
}) {
  const rewardDisplay=useWebVolume01Display(rewardProfileId);
  const rewardColor=styleColor(rewardDisplay),rewardLabel=displayLabel(rewardDisplay);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "HC";

  return (
    <Surface as="section" className="hc-social-profile hc-unified-profile-header" aria-labelledby="hc-social-profile-name" data-profile-cover={cover} style={rewardDisplay?.style==="theme"||rewardDisplay?.style==="gold-kit"?{borderColor:rewardColor}:undefined}>
      <div className="hc-social-cover" aria-hidden="true" style={coverPhoto?{position:"relative",overflow:"hidden"}:undefined}><svg className="hc-remodel-profile-court" viewBox="0 0 300 150" fill="none"><path d="M0 0h300v150H0zM150 0v150M0 30h65v90H0M300 30h-65v90h65"/><circle cx="150" cy="75" r="32"/><path d="M65 42a33 33 0 0 1 0 66M235 42a33 33 0 0 0 0 66"/></svg>{coverPhoto}</div>
      <div className="hc-social-profile-body">
        <div className="hc-social-avatar-row">
          <div className="hc-social-avatar" aria-hidden="true" style={rewardColor?{boxShadow:"0 0 0 3px "+rewardColor}:undefined}>
            {avatarUrl ? <img src={avatarUrl} alt="" /> : initials}
          </div>
          {actions && <div className="hc-social-actions">{actions}</div>}
        </div>
        <h1 id="hc-social-profile-name">{name} {badge}</h1>
        {rewardLabel&&<span style={{display:"inline-flex",border:"1px solid "+(rewardColor||"#E87932"),borderRadius:24,padding:"4px 9px",fontSize:12,fontWeight:800}}>VOL. 01 · {rewardLabel}</span>}
        {handle && <p className="hc-social-handle">@{handle}</p>}
        {children}
      </div>
    </Surface>
  );
}
