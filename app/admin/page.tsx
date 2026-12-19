import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createAuthClient } from "../../lib/server/supabase-auth";
import { workspaceAccountIsActive } from "../../lib/ambassador/session-access";
import { assuranceForVerifiedUser } from "../../lib/auth/mfa-core";
import AdminSystemHealth from "./AdminSystemHealth";
import AdminAlertPreference from "./AdminAlertPreference";
import AdminVerificationReturn from "./AdminVerificationReturn";

export const metadata:Metadata={title:"Admin Control Center | HoopCheck",robots:{index:false,follow:false}};
const staffLinks=[
 ["Support inbox","/admin/support"],["Safety center","/admin/safety-center"],["Basketball directory","/admin/directory"],
 ["Reviews","/admin/reviews"],["HoopGroups moderation","/admin/hoopgroups"],["Team claims","/admin/claims"]
] as const;
async function verifiedStaff(){
 const auth=await createAuthClient(true);
 const session=await auth.auth.getSession();
 const token=session.data.session?.access_token;
 if(!token)return "signed-out" as const;
 if(session.error)return null;
 const verified=await auth.auth.getUser(token),user=verified.data.user;
 if(verified.error||!user||!user.email_confirmed_at||user.id!==session.data.session?.user.id)return null;
 try{
  const {data,error}=await auth.auth.getClaims(token);
  if(error||data?.claims.role!=="authenticated"||data.claims.sub!==user.id)return null;
  if(assuranceForVerifiedUser(token,user).required)return {kind:"challenge",id:user.id} as const;
  if(!await workspaceAccountIsActive(auth,user.id))return null;
  const [staff,owner,active]=await Promise.all([
   auth.rpc("is_current_user_admin_or_moderator"),auth.rpc("is_approved_claim_owner"),auth.rpc("confirm_active_account_session")
  ]);
  const latest=await auth.auth.getSession();
  if(staff.error||staff.data!==true||active.error||active.data!==true||latest.error||latest.data.session?.user.id!==user.id||latest.data.session.access_token!==token)return null;
  return {kind:"staff",id:user.id,owner:!owner.error&&owner.data===true} as const;
 }catch{return null;}
}
export default async function AdminControlCenter(){
 const staff=await verifiedStaff();
 if(staff==="signed-out")redirect("/login?returnTo=%2Fadmin");
 if(!staff)redirect("/account");
 if(staff.kind==="challenge")return <AdminVerificationReturn owner={staff.id}/>;
 return <main className="page-shell"><div className="page-container" style={{display:"grid",gap:20,paddingBlock:24}}>
  <header className="hero-card"><p className="eyebrow">HoopCheck · Staff workspace</p><h1>Admin Control Center</h1><p>Access operational support, moderation and the worldwide basketball directory.</p><nav className="hc-social-profile-nav" aria-label="Staff shortcuts"><Link href="/account">Account</Link>{staff.owner&&<Link href="/owner-hq">Owner HQ</Link>}</nav></header>
  <AdminSystemHealth key={staff.id} uid={staff.id}/>
  {process.env.NEXT_PUBLIC_HOOPCHECK_ADMIN_ALERTS_ACCEPTED==="true"&&<section className="dashboard-card"><h2>Priority alerts</h2><AdminAlertPreference key={staff.id} uid={staff.id}/><Link href="/admin/support">Open support queue</Link></section>}
  <section className="dashboard-card"><h2>Staff tools</h2><nav className="hc-social-profile-nav" aria-label="Staff tools">{staffLinks.map(([name,href])=><Link key={href} href={href} prefetch={false}>{name}</Link>)}</nav></section>
 </div></main>;
}
