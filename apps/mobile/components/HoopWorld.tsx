import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BrandHeading } from "./BrandHeading";
import Svg, { Circle } from "react-native-svg";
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
  const [mapOpen,setMapOpen]=useState(false);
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
    <View style={{flexDirection:"row",gap:10,alignItems:"center"}}>
      <View style={{alignItems:"center",justifyContent:"center",width:42,height:42,borderStartWidth:3,borderStartColor:theme.accent,backgroundColor:theme.accentSurface}}><Ionicons accessible={false} name="globe-outline" size={23} color={theme.accentText}/></View>
      <View style={{flex:1,minWidth:0,gap:3}}><BrandHeading accessibilityRole="header">HoopWorld</BrandHeading><Text style={{color:theme.muted,fontSize:13}}>Browse basketball by country.</Text></View>
    </View>
    {mapOpen ? <View testID="hoopworld-globe" style={{alignItems:"center",gap:8}}>
      <Svg width="100%" height={168} viewBox="0 0 240 240">
        <Circle cx={120} cy={120} r={108} stroke={theme.accent} strokeWidth={1.5} fill={theme.elevatedSurface}/>
        <Circle cx={120} cy={120} r={5} fill="none" stroke={theme.border} strokeWidth={1}/>
        {pins.map(pin=><Circle key={pin.country} cx={120+108*pin.x} cy={120+108*pin.y} r={highlight?.country===pin.country?7:4.5} fill={pin.region===region.name?theme.accent:theme.muted} stroke={theme.surface} strokeWidth={1} onPress={()=>setHighlight({country:pin.country,region:pin.region})}/>)}
      </Svg>
      <View style={{flexDirection:"row",gap:8,alignSelf:"stretch"}}>
        {([-45,45] as const).map(delta=><Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta<0?"Rotate globe west":"Rotate globe east"} onPress={()=>rotate(delta)} style={{flex:1,minHeight:44,justifyContent:"center",alignItems:"center",borderRadius:12,borderWidth:1,borderColor:theme.border}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{delta<0?"← West":"East →"}</Text></Pressable>)}
      </View>
      {highlight?<Pressable accessibilityRole="link" accessibilityLabel={`Search basketball directory for ${highlight.country} from globe`} onPress={searchPin} style={{minHeight:44,alignSelf:"stretch",justifyContent:"center",alignItems:"center",backgroundColor:theme.foreground,borderRadius:12}}><Text style={{color:theme.background,fontWeight:"700"}}>Explore {highlight.country}</Text></Pressable>:<Text style={{color:theme.muted,fontSize:12,textAlign:"center"}}>Rotate the globe or select a country dot. Use the country list below for direct access.</Text>}
    </View> : null}
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {worldRegions.map(item=><Pressable key={item.name} accessibilityRole="button" accessibilityState={{selected:region.name===item.name}} onPress={()=>{setSelected(item.name);setCenter(regionCenters[item.name]);setHighlight(null);}} style={{minHeight:44,borderRadius:22,paddingHorizontal:14,justifyContent:"center",backgroundColor:region.name===item.name?theme.foreground:theme.elevatedSurface}}><Text style={{fontWeight:"700",color:region.name===item.name?theme.background:theme.foreground}}>{item.name}</Text></Pressable>)}
    </View>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{region.countries.map(country=><Pressable key={country} accessibilityRole="link" accessibilityLabel={`Search basketball directory for ${country}`} onPress={()=>{const q=worldSearchCountry(region.name,country);if(q)router.push({pathname:"/search",params:{q}});}} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:12,borderColor:theme.border,borderWidth:1}}><Text style={{color:theme.foreground,fontWeight:"600"}}>{country}</Text></Pressable>)}</View>
    <Pressable accessibilityRole="button" aria-expanded={mapOpen} onPress={()=>{setMapOpen(value=>!value);setHighlight(null);}} style={{minHeight:44,justifyContent:"center",alignSelf:"flex-start"}}>
      <Text style={{color:theme.accentText,fontWeight:"700"}}>{mapOpen ? "Hide globe" : "Show interactive globe"}</Text>
    </Pressable>
    <Text style={{color:theme.muted,fontSize:12}}>{mapOpen ? "Markers show approximate country centers, not arenas." : "Featured countries. Use Search for the full directory."}</Text>
  </View>;
}
