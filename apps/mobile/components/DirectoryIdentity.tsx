import { nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import { View } from "react-native";
import { Image } from "expo-image";
import { directoryArtworkCachePolicy } from "../src/directoryArtworkCache";
import { useEffect, useState } from "react";
import { AppText } from "./AppText";
import { Chip } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { crestInitials } from "../src/crest";
import { countryFlag } from "../src/countryFlag";

type CrestProps = { name: string; kind?: "teams" | "women" | "leagues"; size?: number; logoUrl?: string | null; publicDirectoryLogo?: boolean };
export function DirectoryCrest({ name, kind = "teams", size = 48, logoUrl, publicDirectoryLogo }: CrestProps) {
  let url: string | null = null;
  try {
    // Native Image bypasses the fetch boundary; no Review URI is approved yet.
    const value = new URL(nativeRawCapabilityAllowed("private-media") ? logoUrl || "" : "");
    if (value.protocol === "https:" && !value.username && !value.password) url = value.toString();
  } catch { /* Invalid or missing artwork uses the named fallback. */ }
  return <CrestSurface key={JSON.stringify([name, kind, url])} name={name} kind={kind} size={size} url={url} publicDirectoryLogo={publicDirectoryLogo} />;
}
function CrestSurface({name,size,url,publicDirectoryLogo}:{name:string;kind:NonNullable<CrestProps["kind"]>;size:number;url:string|null;publicDirectoryLogo?:boolean}) {
  const t = useEntryTheme();
  const initials = crestInitials(name);
  const [failed,setFailed]=useState(false);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    if(!url || failed || loaded)return;
    const timer=setTimeout(()=>setFailed(true),8000);
    return ()=>clearTimeout(timer);
  },[url,failed,loaded]);
  const officialImage = Boolean(url && !failed);
  return <View accessible accessibilityRole="image" accessibilityLabel={loaded && officialImage ? name + " logo" : name + " initials badge"} style={{ alignSelf: "center", borderRadius: Math.round(size*.25), borderWidth: 1, borderColor: t.border, padding: 3, backgroundColor: t.surface }}>
    <View style={{width:size,height:size,alignItems:"center",justifyContent:"center"}}>
      {(!officialImage || !loaded) ? <AppText accessible={false} adjustsFontSizeToFit numberOfLines={1} style={{color:t.accentText,fontFamily:"HCBarlowCondensed",fontSize:Math.round(size*.70),maxWidth:size,textAlign:"center"}}>{initials}</AppText> : null}
      {officialImage ? <Image accessible={false} alt="" source={{uri:url!}} onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)} contentFit="contain" cachePolicy={directoryArtworkCachePolicy(url,publicDirectoryLogo)} recyclingKey={url ?? undefined} style={{position:"absolute",top:0,left:0,width:size,height:size,opacity:loaded?1:0}} /> : null}
    </View>
  </View>;
}
export function CountryChip({ country,label }: { country: string | null | undefined;label?:string }) {
  if (!country) return null;
  return <View style={{ alignSelf: "flex-start" }}><Chip>{[countryFlag(country), label??country].filter(Boolean).join(" ")}</Chip></View>;
}
