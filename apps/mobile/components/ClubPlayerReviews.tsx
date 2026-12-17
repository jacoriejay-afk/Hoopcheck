import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { Button } from "../src/primitives";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { nativeNavigationText } from "../src/native/navigationCopy";
import { asphaltHomeSurface } from "../src/native/asphaltHome";
import { TeamReviewStars } from "./team-reference";

export function ClubPlayerReviews({ onOpen, onWrite, children }: {
  onOpen?: () => void; onWrite?: () => void; children?: ReactNode;
}) {
  const t=useEntryTheme();
  const { language }=useNativeLanguage();
  const label=nativeFeatureText(language,"Player reviews");
  return <View testID="club-player-reviews" style={{gap:t.spacing.sm}}>
    <View style={{gap:t.spacing.sm,padding:t.spacing.md,backgroundColor:t.accentSurface,borderRadius:t.radius.card,borderStartWidth:3,borderStartColor:t.accent}}>
      <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
        <Ionicons accessible={false} name="chatbox-ellipses-outline" size={22} color={t.accentText}/>
        <Text accessibilityRole="header" style={{...t.type.section,color:t.foreground,flex:1,minWidth:0}}>{label}</Text>
      </View>
      <Text style={{...t.type.body,color:t.foreground}}>{nativeFeatureText(language,"Read approved accounts from players who played for this club.")}</Text>
      {onOpen?<Button secondary onPress={onOpen}>{nativeFeatureText(language,"Open player reviews")}</Button>:null}
      {onWrite?<Button onPress={onWrite}>{nativeNavigationText(language,"Write a review")}</Button>:null}
    </View>
    {children}
  </View>;
}

export function ClubPlayerReviewCard({review,season,children}:{
  review:{overall_rating:number|null;title:string|null;body:string|null;created_at:string};
  season?:string|null;
  children?:ReactNode;
}) {
  const t=useEntryTheme();
  const {language}=useNativeLanguage();
  const date=new Date(review.created_at);
  const material=asphaltHomeSurface(t.mode,t.family);
  const when=Number.isFinite(date.getTime())?new Intl.DateTimeFormat(language,{year:"numeric",month:"short",day:"numeric"}).format(date):null;
  return <View style={{gap:t.spacing.sm,padding:t.spacing.md,backgroundColor:material.panel,borderWidth:1,borderColor:material.line,borderRadius:t.radius.card}}>
    <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center",gap:8}}>
      <TeamReviewStars rating={review.overall_rating} prominent/>
      {season?<Text style={{...t.type.body,color:t.muted,flexShrink:1}}>{season}</Text>:null}
    </View>
    {review.title?<Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{review.title}</Text>:null}
    {review.body?<Text style={{...t.type.body,color:t.foreground}}>{review.body}</Text>:null}
    {when?<Text style={{...t.type.body,color:t.muted}}>{when}</Text>:null}
    {children}
  </View>;
}
