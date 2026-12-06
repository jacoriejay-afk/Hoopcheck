"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { visibleStats } from "../lib/social-profile-counts.mjs";

type FollowTarget = { type: "player" | "team" | "league"; id: string };

type Props = {
  userId: string;
  // Follow target whose genuine follower count is read through the
  // privacy-aware get_follow_count RPC (private profiles stay protected).
  followTarget?: FollowTarget | null;
  // Following is only ever counted for the signed-in owner's own profile:
  // other members' follow lists are not visible enough to state a number.
  isOwn?: boolean;
  linkFollowers?: boolean;
};

// Real post / follower / following counts for a social profile.
// Every value comes from the database at load time; a stat that cannot be
// loaded or is not visible to this viewer is omitted, never estimated.
export default function SocialProfileStats({ userId, followTarget = null, isOwn = false, linkFollowers = false }: Props) {
  const [results, setResults] = useState<{ posts: number | null; followers: number | null; following: number | null } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      let posts: number | null = null;
      let followers: number | null = null;
      let following: number | null = null;
      try {
        const postsRes = await supabase.from("feed_posts").select("id", { count: "exact", head: true }).eq("author_id", userId).eq("status", "approved");
        if (!postsRes.error && typeof postsRes.count === "number") posts = postsRes.count;
      } catch { /* Posts count unavailable; omit it. */ }
      if (followTarget) {
        try {
          const followersRes = await supabase.rpc("get_follow_count", { p_target_type: followTarget.type, p_target_id: followTarget.id });
          if (!followersRes.error && followersRes.data !== null && followersRes.data !== undefined) {
            const value = Number(followersRes.data);
            if (Number.isFinite(value)) followers = value;
          }
        } catch { /* Follower count unavailable or profile private; omit it. */ }
      }
      if (isOwn) {
        try {
          const followingRes = await supabase.from("follow_relationships").select("id", { count: "exact", head: true }).eq("follower_id", userId);
          if (!followingRes.error && typeof followingRes.count === "number") following = followingRes.count;
        } catch { /* Following count unavailable; omit it. */ }
      }
      if (active) setResults({ posts, followers, following });
    })().catch(() => { if (active) setResults({ posts: null, followers: null, following: null }); });
    return () => { active = false; };
  }, [userId, followTarget?.type, followTarget?.id, isOwn]);

  if (!results) {
    return <div className="hc-social-stats hc-social-stats--loading" aria-hidden="true"><span>···</span><span>···</span></div>;
  }
  const stats = visibleStats(results);
  if (stats.length === 0) return null;
  return (
    <ul className="hc-social-stats" aria-label="Profile statistics">
      {stats.map(stat => {
        const body = <><strong>{stat.formatted}</strong><span>{stat.label}</span></>;
        return (
          <li key={stat.key}>
            {stat.key === "followers" && linkFollowers && followTarget
              ? <Link href={`/connections?mode=followers&type=${followTarget.type}&id=${encodeURIComponent(followTarget.id)}`} aria-label={`${stat.value} followers`}>{body}</Link>
              : body}
          </li>
        );
      })}
    </ul>
  );
}
