import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { useEffect, useState } from "react";
import { firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import { ScrollView, Share, Text, View } from "react-native";
import { Button } from "../src/primitives";
import {OwnerOperations} from "./OwnerOperations";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { useNetwork } from "../src/native/network";
import { readWithDeadline } from "../src/native/readDeadline";
import { commissionBreakdown, readWorkspace, type Workspace, type WorkspaceKind } from "../src/native/workspaceClient";
import { supabase } from "../src/lib/supabase";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"";
function money(amount:number|null|undefined,currency="USD") {
  if(typeof amount!=="number"||!Number.isFinite(amount))return "Unavailable";
  try{return new Intl.NumberFormat("en-US",{style:"currency",currency}).format(amount/100);}catch{return "Unavailable";}
}
function date(value:string|null){return value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value)):"Pending";}
export function PrivateWorkspace({kind}:{kind:WorkspaceKind}) {
  const t=useEntryTheme(),{account,loading,retry}=useNativeAccount(),active=useActiveScreen(),{offline}=useNetwork();
  const owner=account?.user.id,allowed=Boolean(owner&&account?.workspaces?.[kind]===true&&!offline);
  const [state,setState]=useState<{owner:string;data:Workspace|null;error:string}|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [shareError,setShareError]=useState<{owner:string;code:string}|null>(null);
  useEffect(()=>{
    setShareError(null);
    if(!active||!allowed||!owner){setState(null);return;}
    const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),25000);
    let live=true;setState(null);
    async function load(){
      try{
        const session=await readWithDeadline(()=>supabase.auth.getSession());
        if(session.error||!session.data.session||session.data.session.user.id!==owner||!owner)throw Error("Verify your account again.");
        const data=await readWorkspace(origin,session.data.session.access_token,owner,kind,controller.signal,firstPartyJsonFetch);
        const after=await readWithDeadline(()=>supabase.auth.getSession());
        if(after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==session.data.session.access_token||controller.signal.aborted)throw Error("Account changed.");
        if(live)setState({owner,data,error:""});
      }catch(e){if(live&&owner)setState({owner,data:null,error:e instanceof Error?e.message:"Workspace unavailable."});}
      finally{clearTimeout(deadline);}
    }
    void load();return()=>{live=false;clearTimeout(deadline);controller.abort();};
  },[active,allowed,owner,kind,refresh]);
  const current=active&&allowed&&state&&state.owner===owner&&(!state.data||state.data.kind===kind)?state:null,data=current?.data;
  async function shareReferral() {
    if (!owner || !active || !allowed || data?.kind !== "ambassador" ||
      !data.dashboard.active || !/^[A-Z0-9_-]{4,40}$/.test(data.dashboard.code)) return;
    const code = data.dashboard.code;
    setShareError(null);
    try {
      await guardNativeExternalAction(()=>Share.share({message:"Know who you’re signing with. Explore HoopCheck™ with my referral link. I may earn a commission if you subscribe.\nhttps://hoopcheck.online/referral/"+code}));
    } catch {
      setShareError({owner,code});
    }
  }
  const title={color:t.foreground,fontFamily:"HoopCheckDisplay",fontSize:23},body={color:t.foreground,fontSize:14},muted={color:t.muted,fontSize:12,lineHeight:18};
  const row=(label:string,value:string|number)=><View key={label} style={{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:10,borderBottomWidth:1,borderColor:t.border}}>
    <Text style={{...muted,flex:1}}>{label}</Text><Text style={{...body,fontWeight:"700",maxWidth:"48%"}}>{value}</Text></View>;
  return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:12,gap:12}}>
    {loading?<Text accessibilityRole="progressbar" style={muted}>Verifying access…</Text>:!allowed?<><Text style={body}>{offline?"Reconnect to verify workspace access.":"This private workspace is not available to your account."}</Text><Button secondary onPress={retry}>Verify access</Button></>:!current?<Text accessibilityRole="progressbar" style={muted}>Loading private workspace…</Text>:current.error?<Text accessibilityRole="alert" style={body}>{current.error}</Text>:null}
    {data?.kind==="owner"?<>
      <Text accessibilityRole="header" style={title}>PLATFORM METRICS</Text>{data.metrics.map(m=>row(m.label,m.value))}
      <Text accessibilityRole="header" style={title}>STRIPE ACTIVITY</Text>
      {data.stripe.error?<Text style={muted}>Stripe reporting unavailable. No financial totals shown.</Text>:<>
        {row("Paid USD invoices (30 days)",data.stripe.paidInvoices)}
        {row("Active Stripe subscriptions",data.stripe.activeSubscriptions??"Unavailable")}
        {row("Gross paid invoice volume",money(data.stripe.grossPaidMinor))}
        {row("Successful USD refunds (30 days)",money(data.stripe.refundedMinor))}
        {data.stripe.incomplete||data.stripe.subscriptionsIncomplete||data.stripe.refundsIncomplete?<Text style={muted}>Partial results: reporting limit reached.</Text>:null}
        <Text style={muted}>Gross invoices by creation date, before fees, taxes and refunds. Refunds use refund creation date; these figures do not calculate net revenue or MRR.</Text>
      </>}
      <Text style={muted}>Financial metrics are read-only. No payment, role or payout changes are performed here.</Text>
      {owner&&active&&process.env.EXPO_PUBLIC_HOOPCHECK_ADMIN_CONTROLS_ACCEPTED==="true"&&<OwnerOperations key={owner} uid={owner}/>}
    </>:data?.kind==="ambassador"?<>
      <Text accessibilityRole="header" style={title}>CAMPAIGN</Text><Text style={body}>{data.dashboard.active?"Active campaign":data.dashboard.status}</Text>
      {row("Referral visits",data.dashboard.clicks)}{row("Verified signups",data.dashboard.signups)}{row("Paid conversions",data.dashboard.conversions)}
      {data.dashboard.totals.map(v=>row("Commission earnings · "+v.currency,money(v.earned,v.currency)))}
      {data.dashboard.active&&/^[A-Z0-9_-]{4,40}$/.test(data.dashboard.code)?<>
        {row("Referral code",data.dashboard.code)}
        <Button onPress={()=>void shareReferral()}>Share referral link</Button>
        {shareError?.owner===owner&&shareError?.code===data.dashboard.code
          ? <Text accessibilityRole="alert" style={{...body,color:t.error}}>Could not open sharing. Try Share referral link again.</Text> : null}
      </>:null}
      <Text accessibilityRole="header" style={title}>RECENT REFERRALS</Text>
      {data.dashboard.referrals.length?data.dashboard.referrals.map(v=>row("Referral "+v.id.slice(0,8)+" · "+date(v.captured_at)+(v.first_paid_at?" · Converted "+date(v.first_paid_at):""),v.stripe_status||"Signed up")):<Text style={muted}>No verified signups yet.</Text>}
      <Text accessibilityRole="header" style={title}>COMMISSIONS</Text>
      {data.dashboard.commissions.length ? data.dashboard.commissions.map(v => {
        const detail = commissionBreakdown(v);
        return <View key={v.id} style={{gap: 3}}>
          {row(date(v.paid_invoice_at)+" · "+v.subscription_plan+" · "+v.commission_rate_bps/100+"% · "+(detail?.status ?? v.status),money(v.earnings,v.currency))}
          {detail ? <Text style={muted}>
            Referral {detail.referral} · {money(detail.gross,v.currency)} collected · {money(detail.deductions,v.currency)} in deductions
            {detail.discount > 0 ? " · "+money(detail.discount,v.currency)+" pre-payment discount" : ""}
          </Text> : <Text style={muted}>Commission breakdown unavailable for this invoice.</Text>}
        </View>;
      }) : <Text style={muted}>No commissions yet.</Text>}
      <Text accessibilityRole="header" style={title}>PAYMENT HISTORY</Text>
      {data.dashboard.payouts.length?data.dashboard.payouts.map(v=>row(date(v.paid_at||v.approved_at)+" · "+v.status,money(v.amount_minor,v.currency))):<Text style={muted}>No payments recorded yet.</Text>}
    </>:null}
    {allowed?<Button secondary onPress={()=>setRefresh(v=>v+1)}>Refresh workspace</Button>:null}
  </ScrollView>;
}
