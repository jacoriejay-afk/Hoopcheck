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
 const owner=useRef<string|null>(null),epoch=useRef(0),lock=useRef(false),hold=useRef(false);
 const [client]=useState(()=>createStoreKitClient({native:NativeStore,session:async()=>{
   const {data:{session},error}=await auth.auth.getSession();
   if(error || !session || session.user.id!==owner.current || hold.current)return null;
   return {id:session.user.id,token:session.access_token};
 },request:scopedRequest,onSynced:()=>{},available:()=>owner.current!==null && !hold.current}));
 async function run(fn:()=>Promise<void>){if(lock.current||hold.current)return;lock.current=true;setBusy(true);try{await fn()}catch{setMessage(hold.current?"QA session held. Stop testing and report to the coordinator.":"QA action held. Check the isolated account and Apple Sandbox state.")}finally{lock.current=false;setBusy(false)}}
 async function assertSandbox(){const i=await NativeStore?.identity();if(!i||typeof i!=="object"||!("environment" in i)||i.environment!=="Sandbox")throw Error("Sandbox required");}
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
 async function catalog(){await assertSandbox();const c=await client.catalog();setProducts(c.canPurchase?c.products:[]);setMessage(c.canPurchase?"Sandbox catalog verified.":"Purchases held.");}
 async function purchase(p:StoreProduct){await assertSandbox();const prepared=await client.prepare(p);if(prepared.environment!=="Sandbox"||prepared.hasTrial||prepared.owner!==owner.current)throw Error("Sandbox paid-only required");const result=await client.purchase(prepared);if(result==="purchased")await membership();else setMessage(result);}
 async function restore(){await assertSandbox();const r=await client.restore();await membership();setMessage(m=>m+" · Restored "+r.restored+", foreign "+r.foreign+", failed "+r.failed);}
 return <SafeAreaView style={{flex:1,padding:24}}><ScrollView keyboardShouldPersistTaps="handled"><Text>HoopCheck — isolated Apple Sandbox QA</Text><Text>{message}</Text>
 {!signed?<><TextInput autoCapitalize="none" autoCorrect={false} placeholder="Assigned Test email" value={email} onChangeText={setEmail} editable={!busy&&!held}/><TextInput secureTextEntry placeholder="Test password" value={password} onChangeText={setPassword} editable={!busy&&!held}/><Button title="Sign in" disabled={busy||held} onPress={()=>void run(login)}/></>:<>
 <Button title="Load verified Sandbox catalog" disabled={busy||held} onPress={()=>void run(catalog)}/>{products.map(p=><Button key={p.id} title={p.title+" · "+p.displayPrice} disabled={busy||held} onPress={()=>void run(()=>purchase(p))}/>)}
 <Button title="Restore purchases" disabled={busy||held} onPress={()=>void run(restore)}/><Button title="Read server membership" disabled={busy||held} onPress={()=>void run(membership)}/><Button title="Sign out" disabled={busy||held} onPress={()=>void run(logout)}/></>}
 </ScrollView></SafeAreaView>;
}
registerRootComponent(App);
