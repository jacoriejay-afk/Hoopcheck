import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
// Only invoked after the existing sealed local GoTrue/PostgREST fixture setup.
export async function verifyGroupCountOnly(f) {
 assert.equal(f.sealed,true);assert.equal(f.origin,"http://127.0.0.1:54321");
 const {owner,member,outsider,low,workspace,checked,slice,sql,call,rpc}=f;
 const ids=[owner.id,member.id,outsider.id];
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
 assert.ok(ids.every(id=>uuid.test(id))&&new Set(ids).size===3&&low.id===owner.id&&low.session!==owner.session);
  // Count-only delta: existing pinned local baseline is retained, no old acceptance replay.
 const group=randomUUID(),publicGroup=randomUUID(),fanTeam=randomUUID();
 const fanDDL=await checked(["migrations/20261106170000_team_fan_groups.sql","c85335e2801328e1f28f6beaeb7b12c9aafc4440"]);
 // This local fixture does not project the unrelated team directory. Only referenced PK
 // and existing Fan role are needed; managed Test already has both and must not replace them.
 sql("CREATE TABLE public.teams(id uuid PRIMARY KEY); ALTER TABLE public.profiles ADD COLUMN account_type text;");
 sql(slice(fanDDL,"create table if not exists public.team_fan_groups (","create table if not exists public.team_fan_group_moderators ("));
 sql(slice(fanDDL,"create table if not exists public.team_fan_group_members (","create table if not exists public.team_fan_group_join_requests ("));
 sql("ALTER TABLE public.team_fan_groups ENABLE ROW LEVEL SECURITY; ALTER TABLE public.team_fan_group_members ENABLE ROW LEVEL SECURITY; REVOKE ALL ON public.team_fan_group_members FROM PUBLIC,anon,authenticated,service_role; GRANT SELECT ON public.team_fan_group_members TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON public.team_fan_group_members TO service_role;");
 // Fixture-only seed of real accepted service-owned Fan rows; no fake JWT, no pending request count.
 sql("UPDATE public.profiles SET account_type='fan' WHERE id IN ('"+owner.id+"','"+member.id+"'); INSERT INTO public.teams VALUES ('"+fanTeam+"'); INSERT INTO public.team_fan_groups(team_id,group_name) VALUES ('"+fanTeam+"','Club Insider'); INSERT INTO public.team_fan_group_members(team_id,user_id,joined_at) VALUES ('"+fanTeam+"','"+owner.id+"',now()-interval '8 days'),('"+fanTeam+"','"+member.id+"',now()-interval '1 day');");
 // Exact reviewed count-only source; caller must pin file hash when publishing fixture.
 const candidate=await readFile(join(workspace,"supabase/candidates/group_count_only_review_only.sql"),"utf8");
 assert.equal(createHash('sha256').update(candidate).digest('hex'),'223ac209a046140a6285c84654350f1cd3f3064be7825d70460b71ec5785ceb9');
 assert.match(candidate,/ROLLBACK;\s*$/);
 sql(candidate.replace(/ROLLBACK;\s*$/,"COMMIT;"));
 // Fixture only, actual grant is deliberately omitted from rollback candidate.
 sql("GRANT EXECUTE ON FUNCTION public.hoop_group_member_activity(uuid,text) TO authenticated; NOTIFY pgrst, 'reload schema';");
 const count=async(who,p_group,p_kind)=>rpc(who,"hoop_group_member_activity",{p_group,p_kind});
 const forbidden=async(who,id,kind)=>{const r=await count(who,id,kind);assert.equal(r.status,403);assert.equal(r.data?.code,"42501");};
 const actual=async(who,id,kind,total,recent,coverage)=>{const r=await count(who,id,kind);assert.equal(r.status,200);assert.equal(r.data.length,1);assert.deepEqual(Object.keys(r.data[0]).sort(),["coverage","member_count","recent_members"]);assert.equal(Number(r.data[0].member_count),total);assert.equal(r.data[0].recent_members===null?null:Number(r.data[0].recent_members),recent);assert.equal(r.data[0].coverage,coverage);};
 // PostgREST reload is asynchronous. Only the exact schema-cache absence may retry.
 let ready=false;
 for(let attempt=0;attempt<12;attempt++){
  const result=await count(owner,fanTeam,"fan");
  if(result.status===404&&result.data?.code==="PGRST202"){
   if(attempt<11)await new Promise(resolve=>setTimeout(resolve,250));
   continue;
  }
  assert.equal(result.status,403);assert.equal(result.data?.code,"42501");ready=true;break;
 }
 assert.ok(ready,"Count RPC schema cache did not reload");
 // Local public space fixture seed, existing owner-default trigger inserts accepted owner membership.
 sql("INSERT INTO public.hoop_group_spaces(id,slug,name,category,owner_id,visibility) VALUES ('"+publicGroup+"','fixture-public','Club Insider','global','"+owner.id+"','public');");
 const joined=await call("/rest/v1/hoop_group_members",{token:member.token,data:{space_id:publicGroup,user_id:member.id,joined_at:"2000-01-01T00:00:00Z"}});
 assert.equal(joined.status,201);
 await forbidden(member,publicGroup,"community");
 sql("UPDATE hoopcheck_group_access.member_aggregate_config SET community_count_enabled=true WHERE singleton;");
 await actual(member,publicGroup,"community",2,null,"unavailable");
 await forbidden(outsider,publicGroup,"community");
 await forbidden(low,publicGroup,"community");
 await forbidden(owner,fanTeam,"fan");
 // Fan is independent even with private Community master still OFF.
 sql("UPDATE hoopcheck_group_access.member_aggregate_config SET fan_recent_enabled=true WHERE singleton;");
 await actual(member,fanTeam,"fan",2,1,"seven_days");await forbidden(outsider,fanTeam,"fan");
 sql("INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES ('"+member.id+"','"+owner.id+"');");
 await actual(member,publicGroup,"community",1,null,"unavailable");
 await actual(member,fanTeam,"fan",1,1,"seven_days");
 sql("DELETE FROM public.user_blocks WHERE blocker_id='"+member.id+"' AND blocked_id='"+owner.id+"';");
 // Private membership through the existing reviewed signed invite path.
 sql("UPDATE hoopcheck_group_access.config SET enabled=true WHERE singleton;");
 const action=async(who,p_action,args)=>{const r=await rpc(who,"hoop_group_access_action",{p_action,...args});assert.equal(r.status,200);assert.equal(r.data?.ok,true);return r.data.id;};
 assert.equal(await action(owner,"create_private_group",{p_target:group,p_name:"Pro Hooper"}),group);
 const invitation=await action(owner,"invite",{p_space:group,p_target:member.id});
 await forbidden(member,group,"community");await action(member,"accept_invite",{p_target:invitation});
 await actual(member,group,"community",2,null,"unavailable");await forbidden(outsider,group,"community");
 sql("UPDATE hoopcheck_group_access.config SET enabled=false WHERE singleton;");
 await forbidden(member,group,"community");await actual(member,publicGroup,"community",2,null,"unavailable");await actual(member,fanTeam,"fan",2,1,"seven_days");
 sql("UPDATE hoopcheck_group_access.config SET enabled=true WHERE singleton;");
 await action(owner,"ban_member",{p_space:group,p_target:member.id});await forbidden(member,group,"community");
 const freezeRequest=randomUUID();
 sql("INSERT INTO public.account_deletion_requests VALUES ('"+freezeRequest+"'); INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id) VALUES ('"+owner.id+"','"+freezeRequest+"');");
 await forbidden(owner,publicGroup,"community");await forbidden(owner,fanTeam,"fan");
 await actual(member,publicGroup,"community",1,null,"unavailable");await actual(member,fanTeam,"fan",1,1,"seven_days");
 sql("UPDATE hoopcheck_group_access.config SET enabled=false WHERE singleton; UPDATE hoopcheck_group_access.member_aggregate_config SET community_count_enabled=false,fan_recent_enabled=false WHERE singleton;");
 assert.equal(sql("SELECT to_regclass('hoopcheck_group_access.member_activity_tracking') IS NULL"),"t");
 console.log("Genuine signed count-only member/outsider/MFA/block/freeze/ban fixture passed; no timestamp tracking.");

}
