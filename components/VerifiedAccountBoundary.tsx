"use client";
import {useEffect,useState,type ReactNode} from "react";
import {supabase} from "../lib/supabase";
import {useAuthState} from "./AuthProvider";

// Remount private page state on every account/token transition, including a
// same-account refresh. Never preserve the previous owner's drafts or consent.
export default function VerifiedAccountBoundary({children}:{children:ReactNode}){
 const {userId}=useAuthState();
 const [generation,setGeneration]=useState(0);
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange(event=>{
   if(event!=="INITIAL_SESSION")setGeneration(n=>n+1);
  });
  return()=>data.subscription.unsubscribe();
 },[]);
 return <PrivateView key={(userId??"guest")+":"+generation}>{children}</PrivateView>;
}
function PrivateView({children}:{children:ReactNode}){return <>{children}</>;}
