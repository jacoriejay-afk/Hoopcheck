import { supabase } from "./supabase";

export type OwnReview = { id: string; status: string; title: string | null; body: string; overall_rating: number; created_at: string; coach_id: string | null; team_id: string | null; league_id: string | null };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unavailable = () => new Error("Your reviews could not be verified. Refresh and try again.");
async function ownerToken(owner: string) {
  const {data,error}=await supabase.auth.getSession();
  if(error || !uuid.test(owner) || data.session?.user.id!==owner || !data.session.access_token) throw unavailable();
  return data.session.access_token;
}
async function stillOwner(owner:string,token:string) {
  if(await ownerToken(owner)!==token) throw unavailable();
}
export async function readOwnReviews(owner:string):Promise<OwnReview[]> {
  const token=await ownerToken(owner);
  const rows:OwnReview[]=[];
  let after:string|null=null;
  while(true) {
    const result=await supabase.rpc("get_own_reviews_page",{p_expected_owner:owner,p_after:after}).setHeader("Authorization",`Bearer ${token}`);
    await stillOwner(owner,token);
    const page=result.data;
    if(result.error || page?.owner_id!==owner || !Array.isArray(page.rows) || page.rows.length>100) throw unavailable();
    for(const row of page.rows) {
      if(!row || typeof row.id!=="string" || !uuid.test(row.id) || (after!==null && row.id<=after) || typeof row.created_at!=="string" || !Number.isFinite(Date.parse(row.created_at))) throw unavailable();
      rows.push(row as OwnReview); after=row.id;
    }
    if(page.rows.length<100) break;
  }
  return rows.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at) || a.id.localeCompare(b.id));
}
export async function hasOwnReview(owner:string,targetType:"team"|"coach"|"league",targetId:string) {
  const token=await ownerToken(owner);
  if(!uuid.test(targetId)) throw unavailable();
  const result=await supabase.rpc("has_own_review",{p_expected_owner:owner,p_target_type:targetType,p_target_id:targetId}).setHeader("Authorization",`Bearer ${token}`);
  await stillOwner(owner,token);
  if(result.error || typeof result.data!=="boolean") throw unavailable();
  return result.data;
}
