import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {Linking,Text,View} from "react-native";
import {useRouter} from "expo-router";
import {readStableMfaSession} from "../../../lib/auth/mfa-core";
import {supabase} from "../src/lib/supabase";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useMfaSession} from "../src/native/mfa";
import {useNetwork} from "../src/native/network";
import {readWithDeadline} from "../src/native/readDeadline";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useEntryTheme} from "../src/theme";
import {Button} from "../src/primitives";
import {AdminSafetyCenter} from "./AdminSafetyCenter";

const origin="https://hoopcheck.online";
const staffLinks=[
  ["Full support inbox","/admin/support"],["Basketball directory","/admin/directory"],
  ["Review moderation","/admin/reviews"],["HoopGroups moderation","/admin/hoopgroups"],["Team claims","/admin/claims"]
] as const;
type ToolPath=typeof staffLinks[number][1];

async function verifyStaff(uid:string, signal:AbortSignal, adminOnly=false){
  const before=await readWithDeadline(()=>readStableMfaSession(supabase,uid));
  if(signal.aborted||before.assurance.level!=="aal2"||before.assurance.required)return null;
  const header="Bearer "+before.token;
  const [identity,staff,active,owner,admin]=await Promise.all([
    readWithDeadline(()=>supabase.auth.getUser(before.token)),
    supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",header).abortSignal(signal),
    supabase.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal),
    supabase.rpc("is_approved_claim_owner").setHeader("Authorization",header).abortSignal(signal),
    adminOnly?supabase.rpc("get_current_user_admin_role").setHeader("Authorization",header).abortSignal(signal):null,
  ]);
  const latest=await readWithDeadline(()=>supabase.auth.getSession());
  if(signal.aborted||before.assurance.expiresAt<=Date.now()||identity.error||identity.data.user?.id!==uid||
    !identity.data.user.email_confirmed_at||staff.error||staff.data!==true||active.error||active.data!==true||
    latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==before.token)return null;
  if(adminOnly&&(admin?.error||admin?.data!=="admin"))return null;
  return {uid,owner:!owner.error&&owner.data===true};
}

function useStaffOwner(){
  const focused=useActiveScreen(),{offline}=useNetwork(),{account,loading}=useNativeAccount(),security=useMfaSession();
  const uid=account?.user.id;
  return focused&&!offline&&!loading&&uid&&security.owner===uid&&security.phase==="ready"&&security.state?.level==="aal2"?uid:null;
}
function useStaffAccess(adminOnly=false){
  const uid=useStaffOwner(),[checked,setChecked]=useState<{uid:string;staff:Awaited<ReturnType<typeof verifyStaff>>}|null>(null);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    setChecked(null);
    if(!uid)return;
    const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
    let live=true;
    void verifyStaff(uid,controller.signal,adminOnly).catch(()=>null).then(staff=>{
      if(live)setChecked({uid,staff:controller.signal.aborted?null:staff});
    }).finally(()=>clearTimeout(deadline));
    return()=>{live=false;clearTimeout(deadline);controller.abort();};
  },[uid,revision,adminOnly]);
  const current=uid&&checked?.uid===uid?checked:null;
  return {uid,staff:current?.staff??null,checking:Boolean(uid&&!current),retry:()=>setRevision(v=>v+1)};
}

export function AdminDiscoveryEntry(){
  const router=useRouter(),{staff}=useStaffAccess(true);
  return staff?<Button testID="account-admin-entry" secondary onPress={()=>router.push("/account/admin")}>Admin Control Center</Button>:null;
}

export function AdminDiscoveryWorkspace(){
  const router=useRouter(),theme=useEntryTheme(),{uid,staff,checking,retry}=useStaffAccess();
  const active=useRef<AbortController|null>(null),[opening,setOpening]=useState(false),[error,setError]=useState("");
  const [websiteOwner,setWebsiteOwner]=useState<string|null>(null);
  const showWebsite=Boolean(staff&&uid===staff.uid&&websiteOwner===staff.uid);
  useLayoutEffect(()=>{
    setOpening(false);setError("");setWebsiteOwner(null);
    return()=>{active.current?.abort();active.current=null;};
  },[uid,staff?.uid]);
  async function openWebsite(path:ToolPath){
    if(!staff||!uid||uid!==staff.uid||!showWebsite||active.current)return;
    if(!staffLinks.some(([,href])=>href===path))return;
    const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
    active.current=controller;setOpening(true);setError("");
    try{
      const fresh=await verifyStaff(uid,controller.signal);
      if(!fresh||controller.signal.aborted||active.current!==controller)throw Error("Staff access unavailable");
      await guardNativeExternalAction(()=>Linking.openURL(origin+path));
    }catch{if(active.current===controller)setError("The website couldn’t open. Confirm your staff access and try again.");}
    finally{clearTimeout(deadline);if(active.current===controller){active.current=null;setOpening(false);}}
  }
  if(checking)return <Text accessibilityRole="progressbar" style={{color:theme.muted}}>Checking staff access…</Text>;
  if(!staff)return <View style={{gap:8}}><Text style={{color:theme.foreground}}>Admin tools require verified staff access and an authenticator session.</Text><Button secondary onPress={()=>router.push("/account/security")}>Account security</Button>{uid?<Button secondary onPress={retry}>Check access again</Button>:null}</View>;
  return <View style={{gap:16}}>
    <View testID="native-admin-tools" style={{gap:8}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:26}}>Admin Control Center</Text>
      <Text style={{color:theme.muted}}>Manage system health, safety reports and available staff tools here in HoopCheck.</Text>
      <AdminSafetyCenter key={staff.uid} showAccessState/>
    </View>
    {staff.owner?<Button secondary onPress={()=>router.push("/account/owner-hq")}>Owner HQ</Button>:null}
    <View style={{gap:8}}>
      <Button testID="admin-website-disclosure" secondary disabled={opening} accessibilityState={{expanded:showWebsite}} onPress={()=>{setError("");setWebsiteOwner(showWebsite?null:staff.uid);}}>Additional website tools</Button>
      {showWebsite?<View testID="admin-website-tools" style={{gap:8}}>
        <Text style={{color:theme.muted}}>These specialist tools require the website. Opening one uses your browser, where you may need to sign in and verify your authenticator separately.</Text>
        {staffLinks.map(([title,href])=><Button key={href} secondary disabled={opening} onPress={()=>void openWebsite(href)}>{title} (website)</Button>)}
        {error?<Text accessibilityRole="alert" style={{color:theme.accentText}}>{error}</Text>:null}
      </View>:null}
    </View>
  </View>;
}
