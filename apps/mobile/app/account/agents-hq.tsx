import { ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {useRouter} from "expo-router";
import {Button,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {PremiumTalentWorkbench} from "../../components/PremiumTalentWorkbench";

/**
 * BD-6 / BA-4 — native Agents HQ: the agent/scout workspace hub,
 * mirroring web /agents-hq. Every destination is an existing native
 * surface on the shared substrate (players directory, teams
 * directory, connections, professional directory, Agent Studio,
 * Creator Studio) — this screen is the role home that ties them
 * together for agent and scout accounts.
 */
const cards=[
  {title:"Find players",body:"Search public player profiles by name and country.",cta:"Explore players",route:"/players"},
  {title:"Research teams",body:"Explore clubs and their public profiles across leagues.",cta:"Team directory",route:"/teams"},
  {title:"Connections",body:"Review your network and access permitted player outreach.",cta:"Open connections",route:"/connections"},
  {title:"Professional directory",body:"Discover public agents and scouts. An identity check is distinct from professional licensing.",cta:"Browse agents & scouts",route:"/account/network?kind=agents"},
  {title:"My professional showcase",body:"Publish or update the opt-in showcase shown in the professional directory.",cta:"Open Agent Studio",route:"/account/agent-studio"},
  {title:"Creator network",body:"Build your own opt-in creator showcase or discover basketball media and trainers.",cta:"Creator Studio",route:"/account/creator-studio"},
] as const;

export default function AgentsHqScreen(){
  const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
  if(!account)return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>{loading?"Checking your account…":"Verify access first."}</Text><Button secondary onPress={retry}>Retry account access</Button></View>;
  if(!["agent","scout"].includes(account.user.accountType))return <View style={{flex:1,padding:t.spacing.lg,gap:t.spacing.md,backgroundColor:t.background}}><Text accessibilityRole="header" style={{...t.type.ui,...t.type.title,color:t.foreground}}>Agents HQ</Text><Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Agents HQ is the workspace for agent and scout accounts. Your account type is {account.user.accountType}.</Text></View>;
  return <ScrollView testID="agents-hq-content" style={{flex:1,backgroundColor:t.background}}
    contentContainerStyle={{width:"100%",maxWidth:680,alignSelf:"center",padding:t.spacing.lg,paddingBottom:t.spacing.xl,gap:t.spacing.lg}}>
      <View style={{gap:t.spacing.sm}}>
        <Text accessibilityRole="header" style={{...t.type.ui,...t.type.title,color:t.foreground}}>Agents HQ</Text>
        <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Your {account.user.accountType} workspace: find players, research teams, manage connections and keep your professional showcase current.</Text>
      </View>
      {process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_TALENT_WORKBENCH==="true"&&account.hasPaidMembership&&account.tier==="premium"&&(account.user.accountType==="agent"||account.user.accountType==="scout")?<PremiumTalentWorkbench key={account.user.id+":"+account.user.accountType} owner={account.user.id} role={account.user.accountType}/>:null}
      {cards.map(card=><GlassCard key={card.title} style={{gap:t.spacing.sm}}>
        <Text accessibilityRole="header" style={{...t.type.ui,...t.type.section,color:t.foreground}}>{card.title}</Text>
        <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>{card.body}</Text>
        <Button secondary onPress={()=>router.push(card.route as never)}>{card.cta}</Button>
      </GlassCard>)}
  </ScrollView>;
}
