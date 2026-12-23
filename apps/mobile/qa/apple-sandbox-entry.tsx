import "react-native-url-polyfill/auto";
import React,{useState,useRef} from "react";
import {registerRootComponent} from "expo";
import {createClient} from "@supabase/supabase-js";
import {SafeAreaView,Text,TextInput,Button,ScrollView} from "react-native";
import NativeStore from "../modules/hoopcheck-storekit";
import {createStoreKitClient,storeRequest,type StoreProduct,type StoreRequest} from "../src/native/storekitClient";

const db="https://oibsppyngtbfaitlxlvl.supabase.co";
const api="https://hoopcheck-apple-sandbox-qa-03c7380a.vercel.app";
const publicKey=process.env.EXPO_PUBLIC_QA_TEST_PUBLISHABLE_KEY;
const ids=[process.env.EXPO_PUBLIC_QA_OWNER_A,process.env.EXPO_PUBLIC_QA_OWNER_B];
const emails=[process.env.EXPO_PUBLIC_QA_EMAIL_A,process.env.EXPO_PUBLIC_QA_EMAIL_B].map(x=>x?.toLowerCase());
if(process.env.EXPO_PUBLIC_QA_TEST_SUPABASE_URL!==db || process.env.EXPO_PUBLIC_QA_TEST_API_URL!==api ||
   !publicKey || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey) ||
   ids.some(x=>!x) || emails.some(x=>!x) || new Set(ids).size!==2 || new Set(emails).size!==2)
  throw Error("QA configuration held.");
const auth=createClient(db,publicKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const transport=storeRequest(api);
const scopedRequest: StoreRequest=async(path,token,body)=>{
  const result=await transport(path,token,body);
  if(path==="/api/mobile/purchases/config" || path==="/api/mobile/purchases/intent"){
    if(!result || typeof result!=="object" || !("environment" in result) || result.environment!=="Sandbox")
      throw Error("Apple QA backend environment held.");
  }
  return result;
};
function App(){
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[message,setMessage]=useState("Sign in to an assigned QA account.");
 const [products,setProducts]=useState<StoreProduct[]>([]),[busy,setBusy]=useState(false),[signed,setSigned]=useState(false),[held,setHeld]=useState(false);
 const owner=useRef<string|null>(null),epoch=useRef(0),lock=useRef(false),hold=useRef(false),identityPending=useRef(false);
 const [client]=useState(()=>createStoreKitClient({native:NativeStore,session:async()=>{
   const {data:{session},error}=await auth.auth.getSession();
   if(error || !session || session.user.id!==owner.current || hold.current)return null;
   return {id:session.user.id,token:session.access_token};
 },request:scopedRequest,onSynced:()=>{},available:()=>owner.current!==null && !hold.current}));
 async function run(fn:()=>Promise<void>,failure="QA action held. Check the isolated account and Apple Sandbox state."){
   if(lock.current||hold.current)return;
   lock.current=true;setBusy(true);
   try{await fn()}catch{setMessage(hold.current?"QA session held. Stop testing and report to the coordinator.":failure)}
   finally{lock.current=false;setBusy(false)}
 }
 function captureOwner(){if(!owner.current||hold.current)throw Error("QA owner required");return{id:owner.current,epoch:epoch.current};}
 function assertCurrent(s:{id:string;epoch:number}){if(hold.current||owner.current!==s.id||epoch.current!==s.epoch)throw Error("QA owner changed");}
 async function assertSigned(s:{id:string;epoch:number}){
   assertCurrent(s);
   const {data:{session},error}=await auth.auth.getSession();
   assertCurrent(s);if(error||!session||session.user.id!==s.id)throw Error("QA session held");
 }
 function assertSandboxResult(i:unknown){
   if(!i||typeof i!=="object"||!("environment" in i)||i.environment!=="Sandbox")throw Error("Sandbox required");
 }
 async function assertSandbox(){
   const s=captureOwner();await assertSigned(s);
   if(!NativeStore||identityPending.current)throw Error("Apple identity read already in progress");
   identityPending.current=true;
   const request=Promise.resolve().then(()=>NativeStore!.identity());
   // A timeout only stops waiting for this non-mutating read. No late result
   // can enable purchases, and no second native identity action can overlap it.
   request.then(()=>{identityPending.current=false},()=>{identityPending.current=false});
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{
     const i=await Promise.race([request,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("Apple identity read timed out")),15000)})]);
     await assertSigned(s);assertSandboxResult(i);
   }finally{if(timer!==undefined)clearTimeout(timer)}
 }
 async function authenticateSandbox(){
   const s=captureOwner();await assertSigned(s);setProducts([]);
   if(!NativeStore)throw Error("Apple StoreKit unavailable");
   if(identityPending.current){setMessage("Previous Apple identity check is still waiting. Force-close and reopen before authenticating Sandbox. No purchase was started.");return;}
   // Explicit button only: refresh can present Apple account authentication,
   // never a purchase sheet. No timeout/retry while this prompt is outstanding.
   setMessage("Waiting for Apple Sandbox authentication. Use only your Sandbox tester if asked. This does not purchase anything.");
   const i=await NativeStore.refreshSandboxIdentity();
   await assertSigned(s);assertSandboxResult(i);
   setMessage("Apple Sandbox identity verified. Tap Load verified Sandbox catalog.");
 }
 async function membership(){const v=await client.membership();setMessage(v?[v.plan??"none",v.provider,v.access_status].join(" · "):"No current membership.");}
 function invalidate(){epoch.current++;owner.current=null;client.setOwner(null);setSigned(false);setProducts([]);setPassword("");setEmail("");}
 async function logout(){
   invalidate();
   try{
     const {error}=await auth.auth.signOut({scope:"local"}); if(error)throw Error("Sign-out not confirmed");
     const result=await auth.auth.getSession(); if(result.error || result.data.session!==null)throw Error("Session remains");
   }catch{hold.current=true;setHeld(true);throw Error("Session held");}
   setMessage("Signed out. Sign in again for the restore check.");
 }
 async function login(){
   const chosenEmail=email.trim().toLowerCase(),index=emails.indexOf(chosenEmail),p=password;
   setPassword("");setProducts([]);if(index<0)throw Error("Unassigned account");
   const current=++epoch.current;
   const {data,error}=await auth.auth.signInWithPassword({email:chosenEmail,password:p});
   if(error||!data.session||epoch.current!==current||data.session.user.id!==ids[index]||
     data.session.user.email?.toLowerCase()!==chosenEmail){
     await logout();throw Error("Wrong Test account");
   }
   owner.current=data.session.user.id;client.setOwner(owner.current);setSigned(true);await membership();
 }
 async function catalog(){
   const s=captureOwner();setProducts([]);setMessage("Checking verified Apple Sandbox identity…");
   try{await assertSandbox()}catch{
     assertCurrent(s);setMessage(identityPending.current
       ?"Apple identity is still waiting. Force-close and reopen if it does not finish; no purchase was started."
       :"Apple Sandbox identity not verified. Tap Authenticate Apple Sandbox. No purchase was started.");return;
   }
   assertCurrent(s);setMessage("Apple Sandbox verified. Checking server configuration and StoreKit catalog…");
   try{
     const c=await client.catalog();await assertSigned(s);setProducts(c.canPurchase?c.products:[]);
     setMessage(c.canPurchase?"Sandbox catalog verified.":"Backend purchases are held; no purchase was started.");
   }catch{
     assertCurrent(s);setProducts([]);setMessage("Sandbox identity passed, but server or Apple catalog verification failed. Report this status; no purchase was started.");
   }
 }
 async function purchase(p:StoreProduct){await assertSandbox();const prepared=await client.prepare(p);if(prepared.environment!=="Sandbox"||prepared.hasTrial||prepared.owner!==owner.current)throw Error("Sandbox paid-only required");const result=await client.purchase(prepared);if(result==="purchased")await membership();else setMessage(result);}
 async function restore(){await assertSandbox();const r=await client.restore();await membership();setMessage(m=>m+" · Restored "+r.restored+", foreign "+r.foreign+", failed "+r.failed);}
 return <SafeAreaView style={{flex:1,padding:24}}><ScrollView keyboardShouldPersistTaps="handled"><Text>HoopCheck — isolated Apple Sandbox QA</Text><Text>{message}</Text>
 {!signed?<><TextInput autoCapitalize="none" autoCorrect={false} placeholder="Assigned Test email" value={email} onChangeText={setEmail} editable={!busy&&!held}/><TextInput secureTextEntry placeholder="Test password" value={password} onChangeText={setPassword} editable={!busy&&!held}/><Button title="Sign in" disabled={busy||held} onPress={()=>void run(login)}/></>:<>
 <Button title="Authenticate Apple Sandbox" disabled={busy||held} onPress={()=>void run(authenticateSandbox,"Apple Sandbox authentication could not be verified. Check your Sandbox tester. No purchase was started.")}/>
 <Button title="Load verified Sandbox catalog" disabled={busy||held} onPress={()=>void run(catalog)}/>{products.map(p=><Button key={p.id} title={p.title+" · "+p.displayPrice} disabled={busy||held} onPress={()=>void run(()=>purchase(p))}/>)}
 <Button title="Restore purchases" disabled={busy||held} onPress={()=>void run(restore)}/><Button title="Read server membership" disabled={busy||held} onPress={()=>void run(membership)}/><Button title="Sign out" disabled={busy||held} onPress={()=>void run(logout)}/></>}
 </ScrollView></SafeAreaView>;
}
registerRootComponent(App);
