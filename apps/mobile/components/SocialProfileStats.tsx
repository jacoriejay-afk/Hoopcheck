import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";

// SOCIAL-1 (native): genuine post / follower counts for a player profile.
// Followers come from the privacy-aware get_follow_count RPC and posts from
// the member's approved HoopFeed posts. A value that cannot be loaded is
// omitted — never estimated or fabricated.
export function SocialProfileStats({ userId }: { userId: string }) {
  const theme = useEntryTheme();
  const [stats, setStats] = useState<{ label: string; value: number }[] | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const out: { label: string; value: number }[] = [];
      try {
        const postsRes = await supabase.from("feed_posts").select("id", { count: "exact", head: true }).eq("author_id", userId).eq("status", "approved");
        if (!postsRes.error && typeof postsRes.count === "number") out.push({ label: "POSTS", value: postsRes.count });
      } catch { /* Posts count unavailable; omit it. */ }
      try {
        const followersRes = await supabase.rpc("get_follow_count", { p_target_type: "player", p_target_id: userId });
        if (!followersRes.error && followersRes.data !== null && followersRes.data !== undefined) {
          const value = Number(followersRes.data);
          if (Number.isFinite(value)) out.push({ label: "FOLLOWERS", value });
        }
      } catch { /* Follower count unavailable or profile private; omit it. */ }
      if (active) setStats(out);
    })().catch(() => { if (active) setStats([]); });
    return () => { active = false; };
  }, [userId]);

  if (!stats || stats.length === 0) return null;
  return (
    <View accessibilityLabel="Profile statistics" style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.md, paddingVertical: theme.spacing.sm, borderTopWidth: 1, borderColor: theme.border, width: "100%" }}>
      {stats.map(stat => (
        <View key={stat.label} style={{ flexGrow: 1, flexBasis: 120, gap: theme.spacing.xs, paddingVertical: 4 }}>
          <Text style={{ ...theme.type.caption, color: theme.muted }}>{stat.label}</Text>
          <Text selectable style={{ ...theme.type.section, fontSize: 20, lineHeight: 26, color: theme.foreground }}>{stat.value.toLocaleString()}</Text>
        </View>
      ))}
    </View>
  );
}
