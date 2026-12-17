import { CourtCardPress } from "./CourtCardPress";
import { useState } from "react";
import { BrandHeading } from "./BrandHeading";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useEditorialType } from "../src/editorialType";
import { asphaltHomeSurface } from "../src/native/asphaltHome";
import { useEntryTheme } from "../src/theme";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeFeatureText } from "../src/native/featureCopy";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useNativeAccount } from "../src/native/useNativeAccount";

// Metro bundles the existing HoopCheck artwork rather than embedding the reference screenshot.
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const COURT_ART = require("../assets/courtside-arena.webp");

const categories = [
  { title: "Teams", detail: "Find and review professional teams", href: "/teams", icon: "shield-outline", accent: "orange" },
  { title: "Coaches", detail: "Check coaching reputations", href: "/coaches", icon: "school-outline", accent: "ink" },
  { title: "Leagues", detail: "Explore leagues worldwide", href: "/leagues", icon: "trophy", accent: "orange" },
  { title: "Men’s basketball", detail: "Men’s teams and leagues", href: "/teams", icon: "basketball", accent: "ink" },
  { title: "Women’s basketball", detail: "Women’s teams and leagues", href: "/womens", icon: "basketball", accent: "pink" },
  { title: "Players", detail: "Find players by username", href: "/players", icon: "person-circle-outline", accent: "ink" },
  { title: "Reviews", detail: "Find a team’s approved reviews", href: "/teams", icon: "star", accent: "ink" },
  { title: "Alerts", detail: "Stay updated on your interests", href: "/notifications", icon: "notifications", accent: "orange" },
] as const;
function DirectoryIndexGlyph({ icon, color, compact = false }: {icon: keyof typeof Ionicons.glyphMap;color:string;compact?:boolean}) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{width:compact?24:36,height:42,flexShrink:0,alignItems:"flex-start",justifyContent:"center"}}>
    <Ionicons accessible={false} name={icon} color={color} size={compact?20:26}/>
  </View>;
}

export function ReferenceCategories({ grid = false, publicOnly = false, directory = false }: { grid?: boolean; publicOnly?: boolean; directory?: boolean }) {
  const theme = useEntryTheme();
  const router = useRouter();
  const { language } = useNativeLanguage();
  const { account } = useNativeAccount();
  const { width, fontScale } = useWindowDimensions();
  const direction = nativeDirection(language);
  const gridColumns = grid && width >= 360 && fontScale < 1.3;
  const copy = (value: string) => nativeFeatureText(language, value);
  const items = categories.filter(item => !(grid && (item.title === "Alerts" || item.title === "Reviews" || item.title === "Men’s basketball")) &&
    !(publicOnly && item.href === "/notifications") && (item.href !== "/players" || !account || canBrowsePlayers(account.user.accountType)));
  const featured = directory ? items.filter(item=>item.title==="Teams" || item.title==="Women’s basketball") : [];
  const lineup = directory ? items.filter(item=>item.title!=="Teams" && item.title!=="Women’s basketball" && item.title!=="Men’s basketball") : items;
  return <View testID={directory ? "search-directory-index" : grid ? "home-quick-access" : undefined} style={{direction,flexDirection:gridColumns?"row":"column",flexWrap:gridColumns?"wrap":"nowrap",gap:directory?0:grid?5:8}}>
    {featured.length ? <View testID="directory-spotlight" style={{flexDirection:width>=350&&fontScale<1.24?"row":"column",gap:7,marginBottom:7}}>
      {featured.map(item=>{
        const accent=theme.accent;
        return <CourtCardPress key={item.title} testID={`directory-${item.title.toLowerCase()}`} accessibilityRole="link"
          accessibilityLabel={copy(item.title)} accessibilityHint={copy(item.detail)} onPress={()=>router.push(item.href)}
          style={({pressed})=>({flex:1,minWidth:0,paddingHorizontal:3,paddingVertical:12,minHeight:116,justifyContent:"space-between",gap:5,borderTopWidth:2,borderTopColor:accent,backgroundColor:pressed?theme.accentSurface:"transparent"})}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
            <Ionicons accessible={false} name={item.icon} size={30} color={accent}/>
            <Ionicons accessible={false} name={direction==="rtl"?"arrow-back":"arrow-forward"} size={16} color={accent}/>
          </View>
          <BrandHeading size="section" tone="#FFFFFF">{copy(item.title)}</BrandHeading>
          <Text style={{color:theme.muted,fontSize:12,lineHeight:17}}>{copy(item.detail)}</Text>
        </CourtCardPress>;
      })}
    </View> : null}
    {lineup.map((item,index) => {
      const color = item.accent==="ink" ? theme.muted : theme.accent;
      const title = grid && item.title === "Teams" ? "Men’s teams" : item.title;
      return <CourtCardPress key={item.title} accessibilityRole="link" accessibilityLabel={copy(title)} accessibilityHint={copy(item.detail)}
        testID={`directory-${item.title.toLowerCase()}`} onPress={() => router.push(item.title === "Reviews" ? { pathname: "/teams", params: { view: "reviews" } } : item.href)}
        style={({ pressed }) => [styles.tile, {
          width: gridColumns ? "48.5%" : "100%", minHeight: grid ? 53 : 61,
          borderColor: theme.border, backgroundColor: pressed ? theme.accentSurface : "transparent",
          ...(grid ? { borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 0, paddingHorizontal: 3, gap: 8 } : {}),
          borderStartWidth: grid ? 0 : 4, borderStartColor: grid ? theme.border : color,
          alignItems: "center", flexDirection: "row",
        }, directory ? {minHeight:61,borderWidth:0,borderStartWidth:0,borderBottomWidth:StyleSheet.hairlineWidth,
          borderColor:theme.border,borderRadius:0,backgroundColor:pressed ? theme.accentSurface : "transparent",paddingHorizontal:3,paddingVertical:8,gap:10} : null]}>
        {directory ? <Text accessible={false} importantForAccessibility="no-hide-descendants" style={{minWidth:20,color:theme.muted,fontSize:11,letterSpacing:.3,...theme.type.numbers}}>{String(index+1).padStart(2,"0")}</Text> : null}

        <DirectoryIndexGlyph icon={item.icon} color={color} compact={grid} />
        <View style={{flex:1,minWidth:0,gap:3}}>
          <BrandHeading size="label" style={directory ? {fontSize:17,lineHeight:20} : undefined}>{copy(title)}</BrandHeading>
          {!grid ? <Text style={{color:theme.muted,fontSize:directory?12:11,lineHeight:directory?17:15}}>{copy(item.detail)}</Text> : null}
        </View>
        <Ionicons accessible={false} name={direction==="rtl"?"arrow-back":"arrow-forward"} size={grid?14:17} color={directory?theme.accentText:theme.muted}/>
      </CourtCardPress>;
    })}
  </View>;
}

export function referenceHeading(color: string, fontSize = 25) {
  return { color, fontSize, lineHeight: Math.ceil(fontSize * 1.12), fontFamily: "HoopCheckDisplay", textTransform: "uppercase" as const };
}

export function ExploreDirectoryLink() {
  const { language } = useNativeLanguage();
  const theme = useEntryTheme();
  const router = useRouter();
  const label = nativeFeatureText(language, "Explore directory");
  const rtl = nativeDirection(language) === "rtl";
  return <CourtCardPress accessibilityRole="link" accessibilityLabel={label} testID="reference-explore-directory"
    onPress={() => router.push("/search")}
    style={({pressed})=>({minHeight:44,maxWidth:"100%",flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:6,opacity:pressed?.65:1})}>
    <Text style={{color:theme.accentText,fontWeight:"700",fontSize:13,flexShrink:1}}>{label}</Text>
    <Ionicons accessible={false} name={rtl?"arrow-back":"arrow-forward"} size={14} color={theme.accentText}/>
  </CourtCardPress>;
}

export function ReferenceSearchField({ value, onChange, onSubmit, onClear, onFocus, onBlur, placeholder, inputLabel, clearLabel, asphalt = false }: {
  value:string;onChange:(value:string)=>void;onSubmit:()=>void;onClear?:()=>void;onFocus?:()=>void;onBlur?:()=>void;
  placeholder?:string;inputLabel?:string;clearLabel?:string;asphalt?:boolean;
}) {
  const theme=useEntryTheme(),type=useEditorialType();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language),[focused,setFocused]=useState(false);
  const label=inputLabel??nativeFeatureText(language,"Search basketball directory");
  const hint=placeholder??nativeFeatureText(language,"Search teams, coaches, leagues…");
  const material=asphaltHomeSurface(theme.mode,theme.family);
  const clearable=typeof onClear==="function";
  const showAction=!clearable||value.length>0;
  return <View testID="court-search-field" style={[styles.search,{direction,borderBottomColor:focused?theme.accentText:theme.border},asphalt?{paddingStart:10,paddingEnd:3,borderWidth:1,borderColor:focused?theme.accentText:material.line,borderRadius:10,backgroundColor:material.panel}:null]}>
    <Ionicons accessible={false} name="search-outline" size={18} color={focused?theme.accentText:theme.muted}/>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
      onFocus={()=>{setFocused(true);onFocus?.();}} onBlur={()=>{setFocused(false);onBlur?.();}}
      placeholder={hint} placeholderTextColor={theme.muted} selectionColor={theme.accent}
      returnKeyType="search" onSubmitEditing={onSubmit} autoCapitalize="none" autoCorrect={false} maxLength={100}
      style={{...styles.searchInput,...type("body",value||hint),color:theme.foreground,textAlign:direction==="rtl"?"right":"left"}}/>
    {showAction ? <Pressable accessibilityRole="button" accessibilityLabel={clearable ? (clearLabel??nativeFeatureText(language,"Clear search")) : nativeFeatureText(language,"Search")} onPress={clearable?onClear:onSubmit}
      style={({pressed})=>({...styles.searchAction,backgroundColor:clearable||asphalt?(pressed?theme.accentSurface:"transparent"):theme.button,opacity:pressed?.78:1})}>
      <Ionicons accessible={false} name={clearable?"close":direction==="rtl"?"arrow-back":"arrow-forward"} size={19} color={clearable?theme.foreground:asphalt?theme.accentText:theme.onButton}/>
    </Pressable> : <View accessible={false} pointerEvents="none" style={styles.searchAction}/>}
  </View>;
}

const styles = StyleSheet.create({
  tile: { borderRadius: 8, borderWidth: 1, padding: 9, gap: 7, flexGrow: 0 },
  search: { minHeight: 50, borderBottomWidth: 1, paddingStart: 3, paddingEnd: 0, gap: 8, flexDirection: "row", alignItems: "center" },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, paddingVertical: 7, paddingHorizontal: 0 },
  searchAction: { width: 44, height: 44, minHeight: 44, flexShrink: 0, alignItems: "center", justifyContent: "center", borderRadius: 2 },
});
