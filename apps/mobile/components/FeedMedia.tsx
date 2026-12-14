import {Image} from "expo-image";
import {sameAuthSessionToken} from "../../../lib/auth/mfa-core";
import {readFeedPhotoInMemory} from "../src/native/feedPhotoMemory";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";
import { FeedVideo } from "./FeedVideo";
import { BrandMark } from "./BrandLockup";
import { supabase } from "../src/lib/supabase";
import { authorizedFeedMediaGrant } from "../src/native/feedClient";
import { useEntryTheme } from "../src/theme";
const origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online";
const project = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
export function FeedMedia({ userId, postId, reference, video = false, enabled, preload = false, loop = false, height = 300 }: { userId: string; height?: number; postId: string; reference: string; video?: boolean; enabled: boolean; preload?: boolean; loop?: boolean }) {
  const theme = useEntryTheme();
  const shouldAuthorize = enabled || (preload && video); // Only the next eligible Reel can preauthorize.
  const mediaIdentity=JSON.stringify([userId,postId,reference,video]);
  const [source, setSource] = useState<{ identity:string; uri: string } | null>(null);
  const [imageSize, setImageSize] = useState<{ identity:string; ratio: number } | null>(null);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const expiryRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fail = useCallback(() => { clearTimeout(expiryRef.current); setError(true); setSource(null); }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let objectUrl:string|undefined;
    setError(false);setSource(null);setLoadedUri(null);
    if (!shouldAuthorize) { setSource(null); return () => { active = false; }; }
    const deadline = setTimeout(() => controller.abort(), 15000);
    const load = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !data.session || data.session.user.id !== userId) throw new Error("Missing session");
        const token=data.session.access_token;
        const {uri,expiresAt}=await authorizedFeedMediaGrant(origin,project,token,postId,reference,controller.signal,firstPartyJsonFetch);
        const image=Platform.OS==="web"&&!video?await readFeedPhotoInMemory(uri,controller.signal):null;
        const latest=await supabase.auth.getSession();
        if(!active||controller.signal.aborted)return;
        if(latest.error||latest.data.session?.user.id!==userId||!sameAuthSessionToken(token,latest.data.session.access_token)||!expiresAt||expiresAt<=Date.now())throw Error("Account or access changed");
        objectUrl=image?URL.createObjectURL(image):undefined;
        setSource({identity:mediaIdentity,uri:objectUrl??uri});
        if(!video){
          expiry=setTimeout(()=>{
            setSource(null);
            if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=undefined;}
            setRevision(value=>value+1);
          },Math.max(1,Math.min(50000,expiresAt-Date.now())));
          expiryRef.current=expiry;
        }
      } catch { if (active) { setError(true); setSource(null); } }
      finally { clearTimeout(deadline); }
    };
    void load();
    return () => { active = false; controller.abort(); clearTimeout(deadline); clearTimeout(expiry); if(objectUrl)URL.revokeObjectURL(objectUrl); };
  }, [shouldAuthorize, userId, postId, reference, revision, video, mediaIdentity]);
  const uri=shouldAuthorize&&source?.identity===mediaIdentity?source.uri:null;
  const ratio=imageSize?.identity===mediaIdentity?imageSize.ratio:4/3;
  const mediaHeight = video ? height : Math.min(260, Math.max(120, (width || 320) / ratio));
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ height: mediaHeight, backgroundColor: theme.elevatedSurface, borderRadius: 14, overflow: "hidden", justifyContent: "center" }}>
    {!shouldAuthorize ? <Text style={{ color: theme.muted, padding: 16 }}>Media loads when visible.</Text> : error ? <Pressable accessibilityRole="button" onPress={() => setRevision(value => value + 1)} style={{ minHeight: 48, padding: 16 }}><Text style={{ color: theme.accent }}>Media unavailable. Tap to retry.</Text></Pressable> : !uri ? <ActivityIndicator accessibilityLabel="Authorizing media" color={theme.accent} /> : video ? <FeedVideo height={height} uri={uri} enabled={enabled} loop={loop} onFailure={fail} /> : <><Image key={uri} accessibilityLabel="HoopFeed photo" accessible source={{ uri }} cachePolicy="none" recyclingKey={mediaIdentity} style={{ width: "100%", height: mediaHeight }} contentFit="contain" onLoad={({source:loaded})=>{
      if(loaded.width>0&&loaded.height>0)setImageSize({identity:mediaIdentity,ratio:loaded.width/loaded.height});
      setLoadedUri(uri);
    }} onError={fail} />{loadedUri !== uri ? <ActivityIndicator accessibilityLabel="Loading photo" color={theme.accent} style={{ position: "absolute", alignSelf: "center" }} /> : null}</>}
    {enabled && uri && !error && (video || loadedUri === uri) ? <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: 8, right: 8, flexDirection: "row", gap: 4, alignItems: "center", borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: "rgba(8,8,8,.78)" }}><BrandMark size={18} ink="#F4F4F4" /><Text style={{ color: "#F4F4F4", fontSize: 11, fontWeight: "700" }}>HoopCheck</Text></View> : null}
  </View>;
}
