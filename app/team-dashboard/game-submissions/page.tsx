import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ManagerArenaSetupStatus from "../../../components/ManagerArenaSetupStatus";
import ManagerGameSubmissions from "../../../components/ManagerGameSubmissions";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Game submissions | HoopCheck™ Team HQ",robots:{index:false,follow:false}};
export default async function GameSubmissionsPage({searchParams}:{searchParams:Promise<{teamId?:string|string[]}>}){
 const preview=process.env.VERCEL_ENV==="preview"&&process.env.HOOPDATA_MANAGER_PREVIEW_ENABLED==="true";
 const release=process.env.VERCEL_ENV==="production"&&process.env.HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true"&&process.env.NEXT_PUBLIC_HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true";
 if(!preview&&!release)notFound();
 const isolated=process.env.HOOPDATA_ISOLATED_SUPABASE_URL,production=process.env.HOOPDATA_PRODUCTION_SUPABASE_URL,app=process.env.NEXT_PUBLIC_SUPABASE_URL,isolatedKey=process.env.HOOPDATA_ISOLATED_SUPABASE_PUBLISHABLE_KEY,appKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 let valid=false;
 try{
  if(release&&production&&app&&appKey&&appKey!==process.env.SUPABASE_SERVICE_ROLE_KEY){
   const p=new URL(production),a=new URL(app);
   valid=p.protocol==="https:"&&a.protocol==="https:"&&p.origin===a.origin&&p.pathname==="/"&&a.pathname==="/"&&!p.username&&!p.password&&!p.search&&!p.hash&&!a.username&&!a.password&&!a.search&&!a.hash;
  }
  if(preview&&isolated&&production&&app&&isolatedKey&&appKey&&isolatedKey===appKey){
   const i=new URL(isolated),p=new URL(production),a=new URL(app);
   valid=i.protocol==="https:"&&p.protocol==="https:"&&i.origin===a.origin&&i.origin!==p.origin&&i.pathname==="/"&&a.pathname==="/"&&!i.username&&!i.password&&!i.search&&!i.hash&&!a.username&&!a.password&&!a.search&&!a.hash&&isolatedKey!==process.env.SUPABASE_SERVICE_ROLE_KEY&&isolatedKey!==process.env.HOOPDATA_ISOLATED_SUPABASE_SERVICE_KEY;
  }
 }catch{/* fail closed */}
 if(!valid)notFound();
 const teamId=(await searchParams).teamId;
 if(typeof teamId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(teamId))notFound();
 return <main className="page-shell"><div className="page-container"><header className="hero-card"><p>{preview?"Team HQ · Isolated preview":"Team HQ"}</p><h1>Submit game information</h1><p>Verified team representatives can submit fixture information for independent review. Suggestions never change official fixtures or scores automatically.</p><Link href="/team-dashboard" prefetch={false}>Back to Team HQ</Link></header><ManagerGameSubmissions key={teamId} teamId={teamId.toLowerCase()} legacyResultPreview={preview} fixtureChanges={process.env.HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true"}/>{process.env.NATIVE2_ARENA_CLUB_STATUS_ENABLED==="true"?<ManagerArenaSetupStatus key={teamId+":arena"} teamId={teamId.toLowerCase()}/>:null}</div></main>;
}
