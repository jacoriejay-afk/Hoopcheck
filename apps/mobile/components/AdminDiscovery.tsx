import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {Text,View} from "react-native";
import * as WebBrowser from "expo-web-browser";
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
// These are existing, fixed first-party management pages, not a new privilege grant.
// Staff pages retain their existing web session, MFA and server authorization.
// Admin/owner-only destinations are additionally gated in the native menu.
const controlGroups=[
  {label:"Accounts & verification", tools:[
    ["Users & Player Control","/admin/users","admin"],
    ["Team Managers","/admin/users?account_type=manager","admin"],
    ["Player Verification","/admin/verification","admin"],
    ["Profile Claims","/admin/claims","staff"],
    ["Ambassador administration","/admin/ambassadors","owner"],
  ]},
  {label:"Community & moderation",tools:[
    ["Review Queue","/admin/reviews","staff"],
    ["Agent & Scout Reviews","/admin/agent-reviews","admin"],
    ["Review Comments","/admin/comments","admin"],
    ["HoopGroups moderation","/admin/hoopgroups","staff"],
    ["Team FanFeed","/admin/team-fanfeed","admin"],
    ["Profile Reports","/admin/reports","admin"],
    ["Reels & Safety moderation","/admin/safety-center","staff"],
    ["Story Video Review","/admin/story-video-review","admin"],
  ]},
  {label:"Basketball directory",tools:[
    ["Directory Control Center","/admin/directory","staff"],
    ["Coaches","/admin/directory/manage?kind=coaches","admin"],
    ["Teams","/admin/directory/manage?kind=teams","admin"],
    ["Leagues","/admin/directory/manage?kind=leagues","admin"],
    ["Team Logo Studio","/admin/team-logos","admin"],
    ["League Logo Studio","/admin/league-logos","admin"],
    ["Directory import","/admin/directory/import","admin"],
    ["Relationships","/admin/directory/relationships","admin"],
    ["Data Providers","/admin/directory/providers","admin"],
    ["Rights & Coverage","/admin/rights","admin"],
  ]},
  {label:"Operations & privacy",tools:[
    ["Community Inbox","/admin/support","staff"],
    ["Business Inquiries","/admin/business-inquiries","admin"],
    ["Privacy Requests","/admin/privacy-requests","admin"],
    ["Analytics","/admin/analytics","admin"],
    ["Full Owner HQ","/owner-hq","owner"],
  ]},
] as const;
type AdminTool=typeof controlGroups[number]["tools"][number];
type ToolPath=AdminTool[1];
type StaffAccess={uid:string;owner:boolean;admin:boolean};
function canOpenTool(staff:StaffAccess,path:ToolPath){
  const tool=controlGroups.flatMap<AdminTool>(group=>group.tools).find(([,href])=>href===path);
  return Boolean(tool&&(tool[2]==="staff"||staff.admin&&(tool[2]==="admin"||staff.owner)));
}

async function verifyStaff(uid:string, signal:AbortSignal, adminOnly=false){
  const before=await readWithDeadline(()=>readStableMfaSession(supabase,uid));
  if(signal.aborted||before.assurance.level!=="aal2"||before.assurance.required)return null;
  const header="Bearer "+before.token;
  const [identity,staff,active,owner,admin]=await Promise.all([
    readWithDeadline(()=>supabase.auth.getUser(before.token)),
    supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",header).abortSignal(signal),
    supabase.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal),
    supabase.rpc("is_approved_claim_owner").setHeader("Authorization",header).abortSignal(signal),
    supabase.rpc("get_current_user_admin_role").setHeader("Authorization",header).abortSignal(signal),
  ]);
  const latest=await readWithDeadline(()=>supabase.auth.getSession());
  if(signal.aborted||before.assurance.expiresAt<=Date.now()||identity.error||identity.data.user?.id!==uid||
    !identity.data.user.email_confirmed_at||staff.error||staff.data!==true||active.error||active.data!==true||
    latest.error||latest.data.session?.user.id!==uid||latest.data.session.access_token!==before.token)return null;
  if(adminOnly&&(admin?.error||admin?.data!=="admin"))return null;
  if(admin.error||!["admin","moderator"].includes(admin.data))return null;
  return {uid,owner:!owner.error&&owner.data===true,admin:admin.data==="admin"};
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
  const [diagnosticOwner,setDiagnosticOwner]=useState<string|null>(null);
  useLayoutEffect(()=>{
    setOpening(false);setError("");setDiagnosticOwner(null);
    return()=>{active.current?.abort();active.current=null;};
  },[uid,staff?.uid,staff?.admin,staff?.owner]);
  async function openControl(path:ToolPath){
    if(!staff||!uid||uid!==staff.uid||active.current||!canOpenTool(staff,path))return;
    const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
    active.current=controller;setOpening(true);setError("");
    try{
      const fresh=await verifyStaff(uid,controller.signal);
      if(!fresh||fresh.uid!==uid||!canOpenTool(fresh,path)||controller.signal.aborted||active.current!==controller)throw Error("Staff access unavailable");
      // System-controlled in-app browser sheet, with independent website authentication.
      // No native tokens, injected script, cookie sharing, query credentials or auth callbacks.
      await guardNativeExternalAction(()=>WebBrowser.openBrowserAsync(origin+path));
    }catch{if(active.current===controller)setError("The control couldn’t open. Confirm your staff access and try again.");}
    finally{clearTimeout(deadline);if(active.current===controller){active.current=null;setOpening(false);}}
  }
  if(checking)return <Text accessibilityRole="progressbar" style={{color:theme.muted}}>Checking staff access…</Text>;
  if(!staff)return <View style={{gap:8}}><Text style={{color:theme.foreground}}>Admin tools require verified staff access and an authenticator session.</Text><Button secondary onPress={()=>router.push("/account/security")}>Account security</Button>{uid?<Button secondary onPress={retry}>Check access again</Button>:null}</View>;
  return <View testID="native-admin-tools" style={{gap:16}}>
    <View style={{gap:6}}>
      <Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:26}}>Admin Control Center</Text>
      <Text style={{color:theme.muted}}>Manage accounts, basketball data, content, and platform operations. Secure controls open in the app’s browser sheet; sign in and verify your authenticator there if prompted.</Text>
    </View>
    {error?<Text accessibilityRole="alert" style={{color:theme.accentText}}>{error}</Text>:null}
    {controlGroups.map(group=>{
      const tools=group.tools.filter(([,path])=>canOpenTool(staff,path));
      if(!tools.length)return null;
      return <View key={group.label} style={{gap:6}}>
        <Text accessibilityRole="header" style={{color:theme.foreground,fontSize:17,fontWeight:"700"}}>{group.label}</Text>
        {tools.map(([title,path])=><Button key={path} secondary disabled={opening} onPress={()=>void openControl(path)}>{title}</Button>)}
      </View>;
    })}
    {staff.owner?<Button secondary onPress={()=>router.push("/account/owner-hq")}>Native Owner HQ</Button>:null}
    <View style={{gap:8}}>
      <Button testID="admin-diagnostics-disclosure" secondary accessibilityState={{expanded:diagnosticOwner===staff.uid}} onPress={()=>setDiagnosticOwner(diagnosticOwner===staff.uid?null:staff.uid)}>Safety reports &amp; diagnostics</Button>
      {diagnosticOwner===staff.uid?<AdminSafetyCenter key={staff.uid} showAccessState/>:null}
    </View>
  </View>;
}
