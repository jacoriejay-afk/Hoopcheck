import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";
import { useRouter } from "expo-router";
import { useEntryTheme } from "../src/theme";
import { worldRegions, worldSearchCountry, regionCenters, worldPins, wrapLongitude } from "../src/native/hoopWorld";

/** Global directory entry point. No location collection, account reads or new API. */
export function HoopWorld() {
  const theme=useEntryTheme();
  const router=useRouter();
  const [selected,setSelected]=useState<string>("Europe");
  const region=worldRegions.find(item=>item.name===selected)??worldRegions[0];
  const [center,setCenter]=useState<readonly [number,number]>(regionCenters.Europe);
  const pins=worldPins(center[0],center[1]);
  const [highlight,setHighlight]=useState<{country:string;region:string}|null>(null);
  function rotate(delta:number) {
    setHighlight(null);
    setCenter(current=>[current[0],wrapLongitude(current[1]+delta)]);
  }
  function searchPin() {
    if(!highlight || !pins.some(pin=>pin.country===highlight.country && pin.region===highlight.region))return;
    const q=worldSearchCountry(highlight.region,highlight.country);
    if(q)router.push({pathname:"/search",params:{q}});
  }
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
    <View testID="hoopworld-globe" style={{alignItems:"center",gap:8}}>
      <Svg width="100%" height={240} viewBox="0 0 240 240">
        <Circle cx={120} cy={120} r={108} stroke={theme.accent} strokeWidth={1.5} fill={theme.elevatedSurface}/>
        <Circle cx={120} cy={120} r={5} fill="none" stroke={theme.border} strokeWidth={1}/>
        {pins.map(pin=><Circle key={pin.country} cx={120+108*pin.x} cy={120+108*pin.y} r={highlight?.country===pin.country?7:4.5} fill={pin.region===region.name?theme.accent:theme.muted} stroke={theme.surface} strokeWidth={1} onPress={()=>setHighlight({country:pin.country,region:pin.region})}/>)}
      </Svg>
      <View style={{flexDirection:"row",gap:8,alignSelf:"stretch"}}>
        {([-45,45] as const).map(delta=><Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta<0?"Rotate globe west":"Rotate globe east"} onPress={()=>rotate(delta)} style={{flex:1,minHeight:44,justifyContent:"center",alignItems:"center",borderRadius:12,borderWidth:1,borderColor:theme.border}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{delta<0?"← West":"East →"}</Text></Pressable>)}
      </View>
      {highlight?<Pressable accessibilityRole="link" accessibilityLabel={`Search basketball directory for ${highlight.country} from globe`} onPress={searchPin} style={{minHeight:44,alignSelf:"stretch",justifyContent:"center",alignItems:"center",backgroundColor:theme.foreground,borderRadius:12}}><Text style={{color:theme.background,fontWeight:"700"}}>Explore {highlight.country}</Text></Pressable>:<Text style={{color:theme.muted,fontSize:12,textAlign:"center"}}>Rotate the globe or select a country dot. Use the country list below for direct access.</Text>}
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
      {worldRegions.map(item=><Pressable key={item.name} accessibilityRole="button" accessibilityState={{selected:region.name===item.name}} onPress={()=>{setSelected(item.name);setCenter(regionCenters[item.name]);setHighlight(null);}} style={{minHeight:44,borderRadius:22,paddingHorizontal:14,justifyContent:"center",backgroundColor:region.name===item.name?theme.foreground:theme.elevatedSurface}}><Text style={{fontWeight:"700",color:region.name===item.name?theme.background:theme.foreground}}>{item.name}</Text></Pressable>)}
    </ScrollView>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{region.countries.map(country=><Pressable key={country} accessibilityRole="link" accessibilityLabel={`Search basketball directory for ${country}`} onPress={()=>{const q=worldSearchCountry(region.name,country);if(q)router.push({pathname:"/search",params:{q}});}} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:12,borderColor:theme.border,borderWidth:1}}><Text style={{color:theme.foreground,fontWeight:"600"}}>{country}</Text></Pressable>)}</View>
    <Text style={{color:theme.muted,fontSize:12}}>Featured countries. Globe markers are approximate country centers, not venues or borders. Results use the existing directory; availability varies.</Text>
  </View>;
}
