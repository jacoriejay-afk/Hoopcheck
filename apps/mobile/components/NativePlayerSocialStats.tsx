import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { profileCountRows, verifiedSocialCount, type SocialCounts } from "../src/native/socialProfileStats";
import { readWithDeadline } from "../src/native/readDeadline";

type Props = { viewerId: string; profileId: string; canReadPosts: boolean };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Mounted only inside the authorized, visible player profile, keyed by viewer,
// target and refresh. Every read is pinned to the original session.
export function NativePlayerSocialStats({ viewerId, profileId, canReadPosts }: Props) {
  const theme = useEntryTheme();
  const router = useRouter();
  const own = viewerId === profileId;
  const scope = JSON.stringify([viewerId, profileId, canReadPosts]);
  const [snapshot, setSnapshot] = useState<{scope: string; counts: SocialCounts} | null>(null);
  useEffect(() => {
    setSnapshot(null);
    if (!uuid.test(viewerId) || !uuid.test(profileId)) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const read = <T,>(task: () => PromiseLike<T>) =>
      awaitAbortable(() => readWithDeadline(task, 12000), controller.signal, "Statistics unavailable");
    async function load() {
      try {
        const session = await read(() => supabase.auth.getSession());
        if (session.error || session.data.session?.user.id !== viewerId) return;
        const token = session.data.session.access_token;
        const header = "Bearer " + token;
        const accessStillVisible = async () => {
          if (own) return true;
          const [profile, block] = await read(() => Promise.all([
            supabase.rpc("get_public_player_profile", {p_user_id: profileId}).setHeader("Authorization",header).abortSignal(controller.signal),
            supabase.from("user_blocks").select("blocked_id").eq("blocker_id",viewerId).eq("blocked_id",profileId).setHeader("Authorization",header).abortSignal(controller.signal).maybeSingle(),
          ]));
          return !profile.error && Array.isArray(profile.data) && profile.data.some(row => row.id === profileId) && !block.error && !block.data;
        };
        if (!await accessStillVisible()) return;
        const [posts, followers, following] = await read(() => Promise.allSettled([
          canReadPosts ? supabase.from("feed_posts").select("id",{count:"exact",head:true}).eq("author_id",profileId).eq("status","approved").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).setHeader("Authorization",header).abortSignal(controller.signal) : Promise.resolve(null),
          supabase.rpc("get_follow_count",{p_target_type:"player",p_target_id:profileId}).setHeader("Authorization",header).abortSignal(controller.signal),
          own ? supabase.from("follow_relationships").select("id",{count:"exact",head:true}).eq("follower_id",viewerId).setHeader("Authorization",header).abortSignal(controller.signal) : Promise.resolve(null),
        ]));
        if (!await accessStillVisible()) return;
        const after = await read(() => supabase.auth.getSession());
        if (!active || controller.signal.aborted || after.error || after.data.session?.user.id !== viewerId || after.data.session.access_token !== token) return;
        setSnapshot({scope,counts:{
          posts:posts.status==="fulfilled"&&posts.value&&!posts.value.error?verifiedSocialCount(posts.value.count):null,
          followers:followers.status==="fulfilled"&&followers.value&&!followers.value.error?verifiedSocialCount(followers.value.data):null,
          following:own&&following.status==="fulfilled"&&following.value&&!following.value.error?verifiedSocialCount(following.value.count):null,
        }});
      } catch { /* Missing or unverified counts stay hidden. */ }
      finally {clearTimeout(timer);}
    }
    void load();
    return () => {active=false;clearTimeout(timer);controller.abort();};
  }, [viewerId,profileId,canReadPosts,own,scope]);
  const rows = snapshot?.scope === scope ? profileCountRows(snapshot.counts,own) : [];
  const canOpenOwnPosts = own && canReadPosts && snapshot?.scope === scope;
  if (!rows.length && !canOpenOwnPosts) return null;
  return <View style={{width:"100%",gap:8}}><View accessibilityLabel="Profile statistics" style={{width:"100%",flexDirection:"row",flexWrap:"wrap",paddingVertical:12,borderTopWidth:1,borderBottomWidth:1,borderColor:theme.border,gap:8}}>
    {rows.map(row=><View key={row.label} accessible accessibilityLabel={row.value+" "+row.label} style={{flex:1,minWidth:76,alignItems:"center",gap:3}}><Text style={{color:theme.foreground,fontSize:23,fontWeight:"800"}}>{row.value.toLocaleString("en-US")}</Text><Text style={{color:theme.muted,fontSize:12}}>{row.label}</Text></View>)}
  </View>{canOpenOwnPosts?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{([{label:"My posts",icon:"grid-outline",collection:"mine"},{label:"Saved posts",icon:"bookmark-outline",collection:"saved"}] as const).map(item=><Pressable key={item.collection} accessibilityRole="button" accessibilityLabel={item.label} onPress={()=>router.push({pathname:"/feed",params:{collection:item.collection}})} style={{flex:1,minHeight:44,minWidth:110,borderRadius:14,backgroundColor:theme.elevatedSurface,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:8}}><Ionicons name={item.icon} size={18} color={theme.accent}/><Text style={{color:theme.foreground,fontWeight:"700"}}>{item.label}</Text></Pressable>)}</View>:null}</View>;
}
