import { CourtCardPress } from "./CourtCardPress";
import { useState } from "react";
import Svg, { Path } from "react-native-svg";
import { BrandHeading } from "./BrandHeading";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useEditorialType } from "../src/editorialType";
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
const swatch = { orange: "#D94608", ink: "#131418", pink: "#C52666" };

function DirectoryJerseyBadge({ icon, color, compact = false }: {icon: keyof typeof Ionicons.glyphMap;color:string;compact?:boolean}) {
  const width=compact?29:40,height=compact?31:42;
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{width,height,flexShrink:0,alignItems:"center",justifyContent:"center"}}>
    <Svg width={width} height={height} viewBox="0 0 40 42" style={StyleSheet.absoluteFill}>
      <Path d="M9 1H39V32L30 41H1V10Z" fill={color}/>
      <Path d="M4 32L12 40M37 8L30 1" stroke="#FFFFFF" strokeOpacity={.38} strokeWidth={1}/>
    </Svg>
    <Ionicons accessible={false} name={icon} color="#FFF" size={compact?16:21}/>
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
        const men=item.title==="Teams";
        const ground=men?"#191210":"#29101D";
        const accent=men?"#FF9E69":"#FF95BD";
        return <CourtCardPress key={item.title} testID={`directory-${item.title.toLowerCase()}`} accessibilityRole="link"
          accessibilityLabel={copy(item.title)} accessibilityHint={copy(item.detail)} onPress={()=>router.push(item.href)}
          style={({pressed})=>({flex:1,minWidth:0,padding:11,minHeight:104,justifyContent:"space-between",gap:6,backgroundColor:ground,borderStartWidth:3,borderStartColor:accent,overflow:"hidden",opacity:pressed?.78:1})}>
          <View pointerEvents="none" accessible={false} style={{position:"absolute",end:-18,bottom:-36,width:111,height:111,borderWidth:1,borderRadius:60,borderColor:men?"#593424":"#693044"}}/>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
            <Ionicons accessible={false} name={item.icon} size={23} color={accent}/>
            <Ionicons accessible={false} name={direction==="rtl"?"arrow-back":"arrow-forward"} size={16} color={accent}/>
          </View>
          <BrandHeading size="label" tone="#FFFFFF">{copy(item.title)}</BrandHeading>
          <Text style={{color:"#F5DCD4",fontSize:11,lineHeight:15}}>{copy(item.detail)}</Text>
        </CourtCardPress>;
      })}
    </View> : null}
    {lineup.map((item,index) => {
      const color = swatch[item.accent];
      const title = grid && item.title === "Teams" ? "Men’s teams" : item.title;
      return <CourtCardPress key={item.title} accessibilityRole="link" accessibilityLabel={copy(title)} accessibilityHint={copy(item.detail)}
        testID={`directory-${item.title.toLowerCase()}`} onPress={() => router.push(item.title === "Reviews" ? { pathname: "/teams", params: { view: "reviews" } } : item.href)}
        style={({ pressed }) => [styles.tile, {
          width: gridColumns ? "48.5%" : "100%", minHeight: grid ? 53 : 61,
          borderColor: theme.dark ? theme.border : "#E6E7E8", backgroundColor: pressed ? theme.accentSurface : grid ? "transparent" : theme.surface,
          ...(grid ? { borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 0, paddingHorizontal: 3, gap: 8 } : {}),
          borderStartWidth: grid ? 0 : 4, borderStartColor: grid ? (theme.dark ? theme.border : "#E6E7E8") : color,
          alignItems: "center", flexDirection: "row",
        }, directory ? {minHeight:61,borderWidth:0,borderStartWidth:0,borderBottomWidth:StyleSheet.hairlineWidth,
          borderColor:theme.border,borderRadius:0,backgroundColor:pressed ? theme.accentSurface : "transparent",paddingHorizontal:3,paddingVertical:8,gap:10} : null]}>
        {directory ? <Text accessible={false} importantForAccessibility="no-hide-descendants" style={{minWidth:20,color:theme.muted,fontSize:11,letterSpacing:.3,...theme.type.numbers}}>{String(index+1).padStart(2,"0")}</Text> : null}

        {directory || grid ? <DirectoryJerseyBadge icon={item.icon} color={color} compact={grid}/> : <View style={[styles.categoryIcon, { backgroundColor: color, width: grid ? 32 : 42, height: grid ? 32 : 42 }]}>
          <Ionicons accessible={false} name={item.icon} color="#FFF" size={grid ? 19 : 23} />
        </View>}
        <View style={{flex:1,minWidth:0,gap:3}}>
          <BrandHeading size="label" style={directory ? {fontSize:17,lineHeight:20} : undefined}>{copy(title)}</BrandHeading>
          {!grid ? <Text style={{color:theme.muted,fontSize:directory?12:11,lineHeight:directory?17:15}}>{copy(item.detail)}</Text> : null}
        </View>
        <Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} size={grid?14:17} color={directory?theme.accentText:theme.muted}/>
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

export function ReferenceSearchField({ value, onChange, onSubmit, onClear, onFocus, onBlur, placeholder, inputLabel, clearLabel }: {
  value:string;onChange:(value:string)=>void;onSubmit:()=>void;onClear?:()=>void;onFocus?:()=>void;onBlur?:()=>void;
  placeholder?:string;inputLabel?:string;clearLabel?:string;
}) {
  const theme=useEntryTheme(),type=useEditorialType();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language),[focused,setFocused]=useState(false);
  const label=inputLabel??nativeFeatureText(language,"Search basketball directory");
  const hint=placeholder??nativeFeatureText(language,"Search teams, coaches, leagues…");
  const clearable=typeof onClear==="function";
  const showAction=!clearable||value.length>0;
  return <View testID="court-search-field" style={[styles.search,{direction,backgroundColor:theme.input,borderColor:focused?theme.accentText:theme.border}]}>
    <Ionicons accessible={false} name="search-outline" size={18} color={focused?theme.accentText:theme.muted}/>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
      onFocus={()=>{setFocused(true);onFocus?.();}} onBlur={()=>{setFocused(false);onBlur?.();}}
      placeholder={hint} placeholderTextColor={theme.muted} selectionColor={theme.accent}
      returnKeyType="search" onSubmitEditing={onSubmit} autoCapitalize="none" autoCorrect={false} maxLength={100}
      style={{...styles.searchInput,...type("body",value||hint),color:theme.foreground,textAlign:direction==="rtl"?"right":"left"}}/>
    {showAction ? <Pressable accessibilityRole="button" accessibilityLabel={clearable ? (clearLabel??nativeFeatureText(language,"Clear search")) : nativeFeatureText(language,"Search")} onPress={clearable?onClear:onSubmit}
      style={({pressed})=>({...styles.searchAction,backgroundColor:clearable?(pressed?theme.accentSurface:"transparent"):theme.button,opacity:pressed?.78:1})}>
      <Ionicons accessible={false} name={clearable?"close":direction==="rtl"?"arrow-back":"arrow-forward"} size={19} color={clearable?theme.foreground:theme.onButton}/>
    </Pressable> : <View accessible={false} pointerEvents="none" style={styles.searchAction}/>}
  </View>;
}

const styles = StyleSheet.create({
  tile: { borderRadius: 8, borderWidth: 1, padding: 9, gap: 7, flexGrow: 0 },
  categoryIcon: { alignItems: "center", justifyContent: "center", borderRadius: 11 },
  search: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingStart: 12, paddingEnd: 3, gap: 8, flexDirection: "row", alignItems: "center" },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, paddingVertical: 7, paddingHorizontal: 0 },
  searchAction: { width: 44, height: 44, minHeight: 44, flexShrink: 0, alignItems: "center", justifyContent: "center", borderRadius: 9 },
});
