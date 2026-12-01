import {ScrollView,Text,Switch} from "react-native";
import {Button,GlassCard,Input} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import type {MarketTransport} from "../../../lib/player-market/player-market-client";
import {useMarketAlerts} from "../src/native/useMarketAlerts";
export function MarketAlertsPanel({transport}:{transport:MarketTransport}){
 const t=useEntryTheme(),a=useMarketAlerts(transport),p=a.preferences,label={color:t.foreground,fontSize:16};
 return <ScrollView contentContainerStyle={{padding:16,gap:12}}><Text accessibilityRole="header" style={{...t.type.display,color:t.foreground}}>Job alerts</Text><Text style={{color:t.muted}}>Private matching alerts. Off by default; no push delivery.</Text>
 {a.error?<><Text accessibilityRole="alert" style={label}>{a.error}</Text><Button secondary onPress={a.retry}>Retry</Button></>:null}{a.notice?<Text accessibilityLiveRegion="polite" style={label}>{a.notice}</Text>:null}
 {!a.loading&&<><GlassCard style={{gap:12}}><Text style={{...label,fontWeight:"700"}}>Enable matching alerts</Text><Switch accessibilityLabel="Enable matching alerts" value={p.enabled} onValueChange={enabled=>a.setPreferences(v=>({...v,enabled}))}/><Input accessibilityLabel="Position" placeholder="Position" value={p.position} maxLength={40} onChangeText={position=>a.setPreferences(v=>({...v,position}))}/><Input accessibilityLabel="Country" placeholder="Country" value={p.country} maxLength={80} onChangeText={country=>a.setPreferences(v=>({...v,country}))}/><Button disabled={a.busy} onPress={()=>void a.save()}>Save preferences</Button></GlassCard>
 {a.items.map(j=><GlassCard key={j.id} style={{gap:10}}><Text style={{...label,fontSize:20,fontWeight:"700"}}>{j.title}</Text><Text style={{color:t.muted}}>{j.team_name} · {j.country}</Text><Text style={label}>{j.match_reason}</Text><Button secondary disabled={a.busy} onPress={()=>void a.dismiss(j.id)}>Dismiss</Button></GlassCard>)}
 {!a.error&&!a.items.length?<Text style={label}>No matching alerts.</Text>:null}<Button secondary disabled={a.offset===0} onPress={a.previous}>Previous</Button><Button secondary disabled={!a.more} onPress={a.next}>Next</Button></>}</ScrollView>;
}
