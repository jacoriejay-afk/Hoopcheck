import type {FollowProfileView} from "../src/native/followPrivacyContract";
import {followPrivacyText} from "../../../lib/mobile-copy/follow-privacy-copy";
import {useNativeLanguage} from "../src/native/NativeLanguageProvider";
import { courtsideFeatures } from "../src/native/courtsideFeatures";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../src/lib/supabase";
import { useEntryTheme } from "../src/theme";
import { awaitAbortable } from "../src/native/awaitAbortable";
import { profileStatCells, verifiedSocialCount, verifiedProfileHighlights, visibleProfileHighlights, type SocialCounts } from "../src/native/socialProfileStats";
import Animated,{FadeIn,ReduceMotion} from "react-native-reanimated";
import { useMotionSetting } from "../src/motion/Provider";
import { motion } from "../src/motion/config";
import { readWithDeadline } from "../src/native/readDeadline";

type Props = { followView?:FollowProfileView|null; allowHighlights?:boolean; viewerId: string; profileId: string; canReadPosts: boolean; revealInitial?: boolean; onPostsPress?: () => void; onFollowersPress?: () => void; onFollowingPress?: () => void };
const statEntry=FadeIn.duration(motion.fade).easing(motion.easeOut).reduceMotion(ReduceMotion.System);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Mounted only inside the authorized, visible player profile, keyed by viewer,
// target and refresh. Every read is pinned to the original session.
export function NativePlayerSocialStats({ viewerId, profileId, canReadPosts, followView, allowHighlights=true, revealInitial=false, onPostsPress, onFollowersPress, onFollowingPress }: Props) {
  const router = useRouter();
  const {language}=useNativeLanguage();
  const canonical=followView!==undefined;
  const reduced=useMotionSetting();
  const theme = useEntryTheme();
  const own = viewerId === profileId;
  const scope = JSON.stringify([viewerId, profileId, canReadPosts]);
  const [snapshot, setSnapshot] = useState<{scope: string; counts: SocialCounts; highlights: {id:string;body:string|null}[]} | null>(null);
  useEffect(() => {
    setSnapshot(null);
    if(canonical&&(!allowHighlights||!followView?.content_allowed))return;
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
        const [posts, followers, following, pinned] = await read(() => Promise.allSettled([
          !canonical&&canReadPosts ? supabase.from("feed_posts").select("id",{count:"exact",head:true}).eq("author_id",profileId).eq("status","approved").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).setHeader("Authorization",header).abortSignal(controller.signal) : Promise.resolve(null),
          canonical?Promise.resolve(null):supabase.rpc("get_follow_count",{p_target_type:"player",p_target_id:profileId}).setHeader("Authorization",header).abortSignal(controller.signal),
          canonical?Promise.resolve(null):supabase.rpc("get_public_following_count",{p_user_id:profileId}).setHeader("Authorization",header).abortSignal(controller.signal),
          courtsideFeatures.playerHighlightCollection && canReadPosts ? supabase.from("feed_posts").select("id,body,author_id,status,is_pinned,expires_at,post_kind").eq("author_id",profileId).eq("status","approved").eq("is_pinned",true).is("expires_at",null).neq("post_kind","story").order("pinned_at",{ascending:false}).order("id").limit(6).setHeader("Authorization",header).abortSignal(controller.signal) : Promise.resolve(null),
        ]));
        const pins = pinned.status === "fulfilled" && pinned.value && !pinned.value.error && Array.isArray(pinned.value.data)
          ? verifiedProfileHighlights(pinned.value.data,profileId) : [];
        let highlights = pins;
        if (pins.length) {
          const archived = await read(() => supabase.from("feed_post_archives").select("post_id,user_id").eq("user_id", viewerId).in("post_id", pins.map(row => row.id)).setHeader("Authorization",header).abortSignal(controller.signal));
          highlights = archived.error ? [] : visibleProfileHighlights(pins,archived.data,viewerId);
        }
        if (!await accessStillVisible()) return;
        const after = await read(() => supabase.auth.getSession());
        if (!active || controller.signal.aborted || after.error || after.data.session?.user.id !== viewerId || after.data.session.access_token !== token) return;
        setSnapshot({scope,highlights,counts:{
          posts:posts.status==="fulfilled"&&posts.value&&!posts.value.error?verifiedSocialCount(posts.value.count):null,
          followers:followers.status==="fulfilled"&&followers.value&&!followers.value.error?verifiedSocialCount(followers.value.data):null,
          following:following.status==="fulfilled"&&following.value&&!following.value.error?verifiedSocialCount(following.value.data):null,
        }});
      } catch { /* Missing or unverified counts stay hidden. */ }
      finally {clearTimeout(timer);}
    }
    void load();
    return () => {active=false;clearTimeout(timer);controller.abort();};
  }, [viewerId,profileId,canReadPosts,own,scope,canonical,followView,allowHighlights]);
  const rows = canonical ? followView?.status==="ok"?profileStatCells({posts:followView.posts_count,followers:followView.followers_count,following:followView.following_count},true):[] : snapshot?.scope === scope ? profileStatCells(snapshot.counts,own) : [];
  const cellPress = { posts: onPostsPress, followers: onFollowersPress, following: onFollowingPress } as const;
  const canOpenOwnPosts = own && canReadPosts && snapshot?.scope === scope && !canonical || canonical && own && canReadPosts && followView?.status==="ok";
  const highlights = allowHighlights && snapshot?.scope === scope ? snapshot.highlights : [];
  if (!rows.length && !canOpenOwnPosts && !highlights.length) return null;
  return <View style={{width:"100%",gap:8}}><Animated.View entering={revealInitial&&!reduced?statEntry:undefined} accessibilityLabel="Profile statistics" style={{width:"100%",flexDirection:"row",flexWrap:"wrap",paddingVertical:12,borderWidth:1,borderRadius:theme.radius.card,backgroundColor:theme.surface,borderColor:theme.border,gap:8}}>
    {rows.map(row=>{const press=cellPress[row.key];const cell=<><Text style={{color:theme.foreground,fontSize:25,fontWeight:"800",fontVariant:["tabular-nums"]}}>{canonical?row.value.toLocaleString(language):row.value.toLocaleString("en-US")}</Text><Text style={{color:theme.muted,fontSize:12}}>{canonical?followPrivacyText(language,row.key):row.label}</Text></>;return press?<Pressable key={row.key} accessibilityRole="button" accessibilityLabel={row.value+" "+row.label} onPress={press} style={{flex:1,minWidth:76,alignItems:"center",justifyContent:"center",gap:3,minHeight:48}}>{cell}</Pressable>:<View key={row.key} accessible accessibilityLabel={row.value+" "+row.label} style={{flex:1,minWidth:76,alignItems:"center",gap:3}}>{cell}</View>;})}
  </Animated.View>{canOpenOwnPosts?<View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{([{label:"My posts",icon:"grid-outline",collection:"mine"},{label:"Saved posts",icon:"bookmark-outline",collection:"saved"}] as const).map(item=><Pressable key={item.collection} accessibilityRole="button" accessibilityLabel={item.label} onPress={()=>router.push({pathname:"/feed",params:{collection:item.collection}})} style={{flex:1,minHeight:44,minWidth:110,borderRadius: theme.radius.control,backgroundColor: theme.elevatedSurface,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:8}}><Ionicons name={item.icon} size={18} color={theme.accent}/><Text style={{color:theme.foreground,fontWeight:"700"}}>{item.label}</Text></Pressable>)}</View>:null}    {highlights.length > 0 && <View style={{width:"100%",gap:6}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,...theme.type.section}}>Profile highlights</Text>
      {highlights.map(post => <Pressable key={post.id} accessibilityRole="link" style={{minHeight:44,justifyContent:"center"}}
        onPress={() => router.push({pathname:"/feed",params:{post:post.id}})}>
        <Text numberOfLines={2} style={{color:theme.accent,...theme.type.body}}>{post.body || "View highlighted media"}</Text>
      </Pressable>)}
    </View>}
</View>;
}
