import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";
import { useRouter } from "expo-router";
import { useEntryTheme } from "../src/theme";
import { worldRegions, worldSearchCountry } from "../src/native/hoopWorld";

/** Global directory entry point. No location collection, account reads or new API. */
export function HoopWorld() {
  const theme=useEntryTheme();
  const router=useRouter();
  const [selected,setSelected]=useState<string>("Europe");
  const region=worldRegions.find(item=>item.name===selected)??worldRegions[0];
  return <View testID="hoopworld" style={{borderRadius:18,borderWidth:1,borderColor:theme.border,backgroundColor:theme.surface,padding:16,gap:12}}>
    <View style={{flexDirection:"row",gap:12,alignItems:"center"}}>
      <View style={{width:68,height:68,alignItems:"center",justifyContent:"center"}} accessible={false}>
        <Svg width={64} height={64} viewBox="0 0 64 64">
          <Circle cx={32} cy={32} r={28} fill="none" stroke={theme.accent} strokeWidth={1.8}/>
          <Ellipse cx={32} cy={32} rx={14} ry={28} fill="none" stroke={theme.accent} strokeWidth={1.2}/>
          <Ellipse cx={32} cy={32} rx={24} ry={28} fill="none" stroke={theme.border} strokeWidth={1}/>
          <Path d="M4 32H60M9 17H55M9 47H55" stroke={theme.accent} strokeWidth={1.2} fill="none"/>
        </Svg>
      </View>
      <View style={{flex:1,gap:4}}><Text style={{color:theme.accent,fontSize:11,fontWeight:"800",letterSpacing:1}}>BASKETBALL WITHOUT BORDERS</Text><Text accessibilityRole="header" style={{color:theme.foreground,fontSize:25,fontWeight:"800"}}>HoopWorld</Text><Text style={{color:theme.muted,fontSize:13}}>Explore teams, leagues and talent around the world.</Text></View>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
      {worldRegions.map(item=><Pressable key={item.name} accessibilityRole="button" accessibilityState={{selected:region.name===item.name}} onPress={()=>setSelected(item.name)} style={{minHeight:44,borderRadius:22,paddingHorizontal:14,justifyContent:"center",backgroundColor:region.name===item.name?theme.foreground:theme.elevatedSurface}}><Text style={{fontWeight:"700",color:region.name===item.name?theme.background:theme.foreground}}>{item.name}</Text></Pressable>)}
    </ScrollView>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{region.countries.map(country=><Pressable key={country} accessibilityRole="link" accessibilityLabel={`Search basketball directory for ${country}`} onPress={()=>{const q=worldSearchCountry(region.name,country);if(q)router.push({pathname:"/search",params:{q}});}} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:12,borderColor:theme.border,borderWidth:1}}><Text style={{color:theme.foreground,fontWeight:"600"}}>{country}</Text></Pressable>)}</View>
    <Text style={{color:theme.muted,fontSize:12}}>Featured countries. Results use the existing directory; availability varies.</Text>
  </View>;
}
