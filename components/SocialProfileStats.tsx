"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { visibleStats, verifiedSocialCount, profileStatsForViewer } from "../lib/social-profile-counts.mjs";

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
  type Counts = { posts: number | null; followers: number | null; following: number | null };
  const targetType = followTarget?.type;
  const targetId = followTarget?.id;
  const [revision, setRevision] = useState(0);
  const scope = JSON.stringify([userId, targetType, targetId, isOwn, revision]);
  const [snapshot, setSnapshot] = useState<{scope: string; counts: Counts} | null>(null);

  useEffect(() => {
    // Invalidate immediately on auth changes, without awaiting inside the SDK callback.
    const {data: {subscription}} = supabase.auth.onAuthStateChange(event => {
      if (event !== "INITIAL_SESSION") {
        setSnapshot(null);
        setRevision(value => value + 1);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 12000);
    const load = async () => {
      const initial = await supabase.auth.getSession();
      if (!active || controller.signal.aborted || initial.error) return;
      const token = initial.data.session?.access_token ?? null;
      const viewer = initial.data.session?.user.id ?? null;
      const own = isOwn && viewer === userId;
      if (isOwn && !own) return;
      const signal = controller.signal;
      const postsQuery = supabase.from("feed_posts").select("id", {count: "exact", head: true}).eq("author_id", userId).eq("status", "approved").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).abortSignal(signal);
      if (token) postsQuery.setHeader("Authorization", "Bearer " + token);
      const followerQuery = targetType && targetId ? supabase.rpc("get_follow_count", {p_target_type: targetType, p_target_id: targetId}).abortSignal(signal) : null;
      if (followerQuery && token) followerQuery.setHeader("Authorization", "Bearer " + token);
      const followingQuery = own && token ? supabase.from("follow_relationships").select("id", {count: "exact", head: true}).eq("follower_id", userId).setHeader("Authorization", "Bearer " + token).abortSignal(signal) : null;
      const [posts, followers, following] = await Promise.allSettled([postsQuery, followerQuery, followingQuery]);
      if (!active || signal.aborted) return;
      const after = await supabase.auth.getSession();
      if (!active || signal.aborted || after.error || (after.data.session?.user.id ?? null) !== viewer || (after.data.session?.access_token ?? null) !== token) return;
      setSnapshot({scope, counts: profileStatsForViewer({
        posts: posts.status === "fulfilled" && !posts.value.error ? verifiedSocialCount(posts.value.count) : null,
        followers: followers.status === "fulfilled" && followers.value && !followers.value.error ? verifiedSocialCount(followers.value.data) : null,
        following: following.status === "fulfilled" && following.value && !following.value.error ? verifiedSocialCount(following.value.count) : null,
      }, own)});
    };
    void load().catch(() => { /* Unverified data stays hidden. */ }).finally(() => clearTimeout(deadline));
    return () => { active = false; clearTimeout(deadline); controller.abort(); };
  }, [userId, targetType, targetId, isOwn, scope]);

  const results = snapshot?.scope === scope ? snapshot.counts : null;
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
