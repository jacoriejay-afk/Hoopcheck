import { directoryCountryLabel,directoryDiscoveryText,directoryRegionLabel,type directoryDiscoveryKeys } from "../../../lib/mobile-copy/directory-discovery-copy";
import { countryFlag } from "../src/countryFlag";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeDirection } from "../src/native/languageCopy";
import { useMemo, useState } from "react";
import { PanResponder, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BrandHeading } from "./BrandHeading";
import Svg, { Circle, Ellipse, Line } from "react-native-svg";
import { useRouter } from "expo-router";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";
import { useEntryTheme } from "../src/theme";
import { worldRegions, worldSearchCountry, regionCenters, worldPins, wrapLongitude, worldTravelCountry } from "../src/native/hoopWorld";

/** Global directory entry point. No location collection, account reads or new API. */
export function HoopWorld({defaultOpen=true}:{defaultOpen?:boolean}={}) {
  const theme=useEntryTheme();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const copy=(key:typeof directoryDiscoveryKeys[number],value?:string)=>directoryDiscoveryText(language,key,value);
  const countryLabel=(value:string)=>directoryCountryLabel(language,value,countryFlag(value));
  const router=useRouter();
  const [selected,setSelected]=useState<string>("Europe");
  const region=worldRegions.find(item=>item.name===selected)??worldRegions[0];
  const [center,setCenter]=useState<readonly [number,number]>(regionCenters.Europe);
  const pins=worldPins(center[0],center[1]);
  const [mapOpen,setMapOpen]=useState(defaultOpen);
  const [highlight,setHighlight]=useState<{country:string;region:string}|null>(null);
  function rotate(delta:number) {
    setHighlight(null);
    setCenter(current=>[current[0],wrapLongitude(current[1]+delta)]);
  }
  const globePan=useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>14&&Math.abs(g.dx)>Math.abs(g.dy)*1.5,
    onPanResponderRelease:(_,g)=>{setHighlight(null);setCenter(current=>[current[0],wrapLongitude(current[1]-g.dx*.7)]);},
    onPanResponderTerminationRequest:()=>true,
  }),[setHighlight,setCenter]);
  function searchPin() {
    if(!highlight || !pins.some(pin=>pin.country===highlight.country && pin.region===highlight.region))return;
    const q=worldSearchCountry(highlight.region,highlight.country);
    if(q)router.push({pathname:"/search",params:{q,worldCountry:q}});
  }
  return <View testID="hoopworld" style={{direction,borderRadius: 0,borderBottomWidth: 1,borderColor:theme.border,backgroundColor: "transparent",padding:16,gap:12}}>
    <View style={{flexDirection:"row",gap:10,alignItems:"center"}}>
      <View style={{alignItems:"center",justifyContent:"center",width:42,height:42,borderStartWidth:3,borderStartColor:theme.accent,backgroundColor:theme.accentSurface}}><Ionicons accessible={false} name="globe-outline" size={23} color={theme.accentText}/></View>
      <View style={{flex:1,minWidth:0,gap:3}}><BrandHeading accessibilityRole="header">HoopWorld</BrandHeading><Text style={{color:theme.muted,fontSize:13}}>{copy("globeDescription")}</Text></View>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:mapOpen}} aria-expanded={mapOpen} onPress={()=>{setMapOpen(value=>!value);setHighlight(null);}} style={{minHeight:44,justifyContent:"center",alignSelf:"flex-start"}}>
      <Text style={{color:theme.accentText,fontWeight:"700"}}>{copy(mapOpen?"hideGlobe":"showGlobe")}</Text>
    </Pressable>
    {mapOpen ? <View testID="hoopworld-globe" style={{alignItems:"center",gap:8}}>
      <View style={{width:"100%",maxWidth:320,aspectRatio:1}} {...globePan.panHandlers}><Svg width="100%" height="100%" viewBox="0 0 240 240">
        <Circle cx={120} cy={120} r={108} stroke={theme.accent} strokeWidth={1.5} fill={theme.elevatedSurface}/>
        {/* Schematic graticule is decorative; markers keep their existing projection. */}
        <Ellipse cx={120} cy={120} rx={55} ry={108} fill="none" stroke={theme.accent} strokeOpacity={0.38} strokeWidth={1}/>
        <Ellipse cx={120} cy={120} rx={108} ry={49} fill="none" stroke={theme.accent} strokeOpacity={0.38} strokeWidth={1}/>
        <Line x1={12} y1={120} x2={228} y2={120} stroke={theme.accent} strokeOpacity={0.38} strokeWidth={1}/>
        {pins.map(pin=><Circle key={pin.country} cx={120+108*pin.x} cy={120+108*pin.y} r={highlight?.country===pin.country?7:4.5} fill={pin.region===region.name?theme.accent:theme.muted} stroke={theme.surface} strokeWidth={1} onPress={()=>setHighlight({country:pin.country,region:pin.region})}/>)}
      </Svg></View>
      <View style={{flexDirection:"row",gap:8,alignSelf:"stretch"}}>
        {([-45,45] as const).map(delta=><Pressable key={delta} accessibilityRole="button" accessibilityLabel={copy(delta<0?"rotateWest":"rotateEast")} onPress={()=>rotate(delta)} style={{flex:1,minHeight:44,justifyContent:"center",alignItems:"center",borderRadius:12,borderWidth:1,borderColor:theme.border}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{copy(delta<0?"west":"east")}</Text></Pressable>)}
      </View>
      {highlight?<Pressable accessibilityRole="link" accessibilityLabel={copy("countryAction",countryLabel(highlight.country))} onPress={searchPin} style={{minHeight:44,alignSelf:"stretch",justifyContent:"center",alignItems:"center",backgroundColor:theme.foreground,borderRadius:12}}><Text style={{color:theme.background,fontWeight:"700"}}>{copy("countryAction",countryLabel(highlight.country))}</Text></Pressable>:<Text style={{color:theme.muted,fontSize:12,textAlign:"center"}}>{copy("mapHelp")}</Text>}
      {highlight&&NATIVE2_ENABLED.travelMode&&worldTravelCountry(highlight.country)?<Pressable accessibilityRole="link" onPress={()=>router.push({pathname:"/account/travel-mode",params:{worldCountry:highlight.country}})} style={{minHeight:44,alignSelf:"stretch",justifyContent:"center",alignItems:"center",borderWidth:1,borderColor:theme.border,borderRadius:12}}><Text style={{color:theme.foreground,fontWeight:"700"}}>Travel Mode · {countryLabel(highlight.country)}</Text></Pressable>:null}
    </View> : null}
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
      {worldRegions.map(item=><Pressable key={item.name} accessibilityRole="button" accessibilityState={{selected:region.name===item.name}} onPress={()=>{setSelected(item.name);setCenter(regionCenters[item.name]);setHighlight(null);}} style={{minHeight:44,borderRadius:22,paddingHorizontal:14,justifyContent:"center",maxWidth:"100%",borderWidth:1,borderColor:region.name===item.name?theme.accent:theme.border,backgroundColor:region.name===item.name?theme.accentSurface:theme.elevatedSurface}}><Text style={{fontWeight:"700",color:region.name===item.name?theme.accentText:theme.foreground}}>{directoryRegionLabel(language,item.name)}</Text></Pressable>)}
    </View>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{region.countries.map(country=><Pressable key={country} accessibilityRole="link" accessibilityLabel={copy("countryAction",countryLabel(country))} onPress={()=>{const q=worldSearchCountry(region.name,country);if(q)router.push({pathname:"/search",params:{q,worldCountry:q}});}} style={{minHeight:44,justifyContent:"center",paddingHorizontal:12,borderRadius:12,borderColor:theme.border,borderWidth:1}}><Text style={{color:theme.foreground,fontWeight:"600"}}>{countryLabel(country)}</Text></Pressable>)}</View>
    <Text style={{color:theme.muted,fontSize:12}}>{copy(mapOpen?"markers":"featured")}</Text>
  </View>;
}
