import { nativeRawCapabilityAllowed } from "../src/native/reviewRawEffects";
import { memo, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { directoryArtworkCachePolicy } from "../src/directoryArtworkCache";
import { DirectoryCrest } from "./DirectoryIdentity";
import { useEntryTheme } from "../src/theme";

type Props = { name: string; kind: "teams" | "women" | "leagues"; size?: number; logoUrl?: string | null; logoBg?: string | null; publicDirectoryLogo?: boolean };
export const EntityArtwork = memo(function EntityArtwork(props: Props) {
  // Expo Image does not go through the signed Review fetch transport.
  if (!nativeRawCapabilityAllowed("private-media")) return <DirectoryCrest name={props.name} kind={props.kind} size={props.size} />;
  let url: string | null = null;
  try { const value = new URL(props.logoUrl || ""); if (value.protocol === "https:" && !value.username && !value.password) url = value.toString(); } catch { /* Use the authored fallback when artwork is missing. */ }
  return url ? <RemoteArtwork key={url} {...props} url={url} /> : <DirectoryCrest name={props.name} kind={props.kind} size={props.size} />;
});
function RemoteArtwork({ name, kind, size = 72, logoBg, url, publicDirectoryLogo }: Props & { url: string }) {
  const source = useMemo(() => ({ uri: url }), [url]);
  const theme = useEntryTheme(); const [failed, setFailed] = useState(false); const [loaded, setLoaded] = useState(false);
  // Native image requests can stall without firing onError. Keep the authored
  // identity available and release the loading indicator after a bounded wait.
  useEffect(() => {
    if (loaded || failed) return;
    const timer = setTimeout(() => setFailed(true), 8000);
    return () => clearTimeout(timer);
  }, [loaded, failed]);
  if (failed) return <DirectoryCrest name={name} kind={kind} size={size} />;
  return <View style={{ width: size + 14, height: size + 14, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: theme.border, padding: 6, backgroundColor: logoBg === "light" ? "#FFFFFF" : logoBg === "dark" ? theme.crest.panel : theme.surface }}>
    {!loaded ? <View pointerEvents="none" style={{ position: "absolute", alignSelf: "center", top: 6 }}><DirectoryCrest name={name} kind={kind} size={size} /></View> : null}
    <Image onLoad={() => setLoaded(true)} alt={`${name} logo`} accessibilityLabel={`${name} logo`} source={source} contentFit="contain" cachePolicy={directoryArtworkCachePolicy(url,publicDirectoryLogo)} recyclingKey={url} onError={() => setFailed(true)} style={{ width: size, height: size, opacity: loaded ? 1 : 0 }} />
  </View>;
}
