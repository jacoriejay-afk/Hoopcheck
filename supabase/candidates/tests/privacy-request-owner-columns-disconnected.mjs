import assert from "node:assert/strict";
import fs from "node:fs/promises";
const {PGlite}=await import(process.env.PRIVACY_PGLITE||"@electric-sql/pglite");
const db=new PGlite(),q=(s,a)=>db.query(s,a);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),owner=id(1),peer=id(2),staff=id(3),row=id(11),other=id(12);
const source=await fs.readFile(new URL("../privacy_request_owner_columns_review_only.sql",import.meta.url),"utf8");
const actor=async(who,aal="aal2",session=id(9))=>{await db.exec("RESET ROLE");await q("SELECT set_config('fixture.uid',$1,false),set_config('fixture.aal',$2,false),set_config('fixture.session',$3,false)",[who,aal,session]);await db.exec("SET ROLE authenticated");};
try{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoopcheck_security;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role','authenticated','aal',current_setting('fixture.aal',true),'session_id',current_setting('fixture.session',true),'is_anonymous',false) $$;
 CREATE TABLE auth.users(id uuid,role text,banned_until timestamptz); CREATE TABLE auth.sessions(id uuid,user_id uuid,not_after timestamptz); CREATE TABLE auth.mfa_factors(user_id uuid,status text);
 CREATE FUNCTION hoopcheck_deletion_private.caller_not_frozen() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
 CREATE TABLE public.admin_roles(user_id uuid,role text); ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
 GRANT MAINTAIN ON public.admin_roles TO anon; GRANT SELECT,MAINTAIN ON public.admin_roles TO authenticated; GRANT ALL ON public.admin_roles TO service_role; CREATE POLICY admin_roles_own_read ON public.admin_roles FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
 CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public','pg_catalog' AS $f$
  select exists (
    select 1
    from public.admin_roles
    where user_id = (select auth.uid())
      and trim(lower(role)) in ('admin', 'moderator')
  );
$f$;
 CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
    WHEN coalesce(auth.jwt()->>'aal', 'aal1') NOT IN ('aal1', 'aal2') THEN false
    WHEN auth.jwt()->>'aal' = 'aal2' THEN true
    ELSE NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = (SELECT auth.uid()) AND f.status = 'verified'
    )
  END;
$f$;
 CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT coalesce(
  auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
  AND coalesce(auth.jwt()->>'is_anonymous','false')='false'
  AND NOT (auth.jwt() ? 'client_id')
  AND hoopcheck_deletion_private.caller_not_frozen()
  AND EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
    WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid()
      AND (s.not_after IS NULL OR s.not_after>now())
      AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now())),
  false)
$f$;
 GRANT USAGE ON SCHEMA auth,hoopcheck_deletion_private,hoopcheck_security TO authenticated;
 CREATE POLICY hoopcheck_deletion_freeze ON public.admin_roles AS RESTRICTIVE FOR ALL TO authenticated USING((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK((SELECT hoopcheck_deletion_private.active_caller_session()));
 CREATE POLICY hoopcheck_opted_in_mfa ON public.admin_roles AS RESTRICTIVE FOR ALL TO authenticated USING((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK((SELECT hoopcheck_security.mfa_satisfied()));
 CREATE TABLE public.privacy_requests(id uuid PRIMARY KEY,requester_id uuid,request_type text,details text,status text,admin_notes text,assigned_to uuid,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),completed_at timestamptz);
 ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
 GRANT ALL ON public.privacy_requests TO service_role;
 GRANT SELECT ON public.privacy_requests TO authenticated;
 GRANT INSERT(requester_id,request_type,details) ON public.privacy_requests TO authenticated;
 GRANT UPDATE(status,admin_notes,assigned_to,updated_at,completed_at) ON public.privacy_requests TO authenticated;
 CREATE POLICY "hoopcheck_deletion_freeze" ON public.privacy_requests AS RESTRICTIVE FOR ALL TO authenticated USING((SELECT hoopcheck_deletion_private.active_caller_session())) WITH CHECK((SELECT hoopcheck_deletion_private.active_caller_session()));
 CREATE POLICY "hoopcheck_opted_in_mfa" ON public.privacy_requests AS RESTRICTIVE FOR ALL TO authenticated USING((SELECT hoopcheck_security.mfa_satisfied())) WITH CHECK((SELECT hoopcheck_security.mfa_satisfied()));
 CREATE POLICY "privacy request admin update" ON public.privacy_requests FOR UPDATE TO authenticated USING(is_current_user_admin_or_moderator()) WITH CHECK(is_current_user_admin_or_moderator());
 CREATE POLICY "privacy request owner create" ON public.privacy_requests FOR INSERT TO authenticated WITH CHECK(requester_id=(SELECT auth.uid()));
 CREATE POLICY "privacy request owner read" ON public.privacy_requests FOR SELECT TO authenticated USING(requester_id=(SELECT auth.uid()) OR is_current_user_admin_or_moderator());
 `);
 for(const who of [owner,peer,staff]){await q("INSERT INTO auth.users VALUES($1,'authenticated',NULL)",[who]);await q("INSERT INTO auth.sessions VALUES($1,$2,NULL)",[id(9),who]);}
 await q("INSERT INTO public.admin_roles VALUES($1,'moderator')",[staff]);
 await q("INSERT INTO public.privacy_requests(id,requester_id,request_type,details,status,admin_notes,assigned_to) VALUES($1,$2,'access','synthetic','open','staff-only synthetic',$3),($4,$5,'export','synthetic','completed','staff-only other',$3)",[row,owner,staff,other,peer]);
 // Before: owner can read hidden assigned_to and notes under legacy ACL.
 await actor(owner);assert.equal((await q("SELECT admin_notes,assigned_to FROM privacy_requests")).rows.length,1);
 await db.exec("RESET ROLE");assert.match(source,/ROLLBACK;\s*$/);await db.exec(source.replace(/ROLLBACK;\s*$/,"COMMIT;"));
 await actor(owner);
 assert.deepEqual((await q("SELECT id,requester_id,request_type,details,status,created_at,updated_at FROM privacy_requests")).rows.map(r=>r.id),[row]);
 for(const field of ["admin_notes","assigned_to","*"])await assert.rejects(q("SELECT "+field+" FROM privacy_requests"),/permission denied/);
 await assert.rejects(q("SELECT * FROM admin_list_privacy_requests('all')"),/staff access unavailable/);
 console.log("PASS owner safe columns and hidden raw reads denied");
 await actor(staff,"aal1");await assert.rejects(q("SELECT * FROM admin_list_privacy_requests('all')"),/staff access unavailable/);
 await actor(staff,"aal2",id(99));await assert.rejects(q("SELECT * FROM admin_list_privacy_requests('all')"),/staff access unavailable/);
 await actor(staff);assert.equal((await q("SELECT * FROM admin_list_privacy_requests('all')")).rows.length,2);assert.equal((await q("SELECT * FROM admin_list_privacy_requests('active')")).rows[0].id,row);assert.equal((await q("SELECT * FROM admin_list_privacy_requests('completed')")).rows[0].id,other);await assert.rejects(q("SELECT * FROM admin_list_privacy_requests('wrong')"),/staff access unavailable/);
 console.log("PASS AAL2 exact active staff only, both filters preserved");
 const before=(await q("SELECT updated_at FROM privacy_requests WHERE id=$1",[row])).rows[0].updated_at;
 assert.equal((await q("UPDATE privacy_requests SET status='in_progress',admin_notes='synthetic update',updated_at=now()+interval '1 second' WHERE id=$1 AND updated_at=$2 RETURNING id",[row,before])).rows.length,1);
 assert.equal((await q("UPDATE privacy_requests SET status='denied' WHERE id=$1 AND updated_at=$2 RETURNING id",[row,before])).rows.length,0);
 await actor(owner);assert.equal((await q("UPDATE privacy_requests SET status='denied' WHERE id=$1 RETURNING id",[row])).rows.length,0);
 console.log("PASS existing admin optimistic update and owner write denial");
}finally{await db.close();}

// Execute the actual save function body with synthetic client and setter
// doubles. No React mount or live record access; no source branch substitution.
const page=await fs.readFile(new URL("../../../app/admin/privacy-requests/page.tsx",import.meta.url),"utf8");
const start=page.indexOf("  async function save(row: PrivacyRequest) {");
const end=page.indexOf("\n  return (",start);
assert.ok(start>=0&&end>start);
const saveSource=page.slice(start,end).replace("row: PrivacyRequest","row").replace("capturedToken: string | null","capturedToken");
async function checkSave({proofs=[],response={data:[],error:null},mutationError=false,advanceGeneration=false}={}){
 const trace={clear:0,update:0,errors:[],load:0,proof:0};
 const generation={current:1},sessionOwner={current:staff};
 const synthetic={id:row,assigned_to:null,updated_at:"old",completed_at:null};
 const args={
  userId:staff,saving:{current:false},sessionOwner,drafts:{[row]:{status:"open",admin_notes:"synthetic"}},
  requestGeneration:generation,setSavingId(){},setMessage(){},setError(s){trace.errors.push(s);},
  clearSensitiveState(){trace.clear++;generation.current++;sessionOwner.current=null;},
  staffProof:async()=>{const value=proofs[trace.proof++];if(value instanceof Error)throw value;return value;},
  supabase:{auth:{getUser:async()=>({data:{user:{id:staff}},error:null})},from(){trace.update++;const chain={update(){return chain;},eq(){return chain;},select(){return chain;},async setHeader(){if(advanceGeneration)generation.current++;if(mutationError)throw Error("transport");return response;}};return chain;}},
  window:{location:{}},load:async()=>{trace.load++;}
 };
 await new Function(...Object.keys(args),saveSource+"\nreturn save;")(...Object.values(args))(synthetic);
 return trace;
}
for(const proofs of [[Error("revoked")],["bearer",Error("revoked")],["bearer","new bearer"]]){
 const t=await checkSave({proofs});assert.equal(t.clear,1);assert.match(t.errors.at(-1),/verify staff access/);
 assert.equal(t.update,proofs[0] instanceof Error?0:1);
}
const conflict=await checkSave({proofs:["bearer","bearer"]});assert.equal(conflict.clear,0);assert.match(conflict.errors.at(-1),/newer update/);
const transport=await checkSave({proofs:["bearer","bearer"],mutationError:true});assert.equal(transport.clear,0);assert.match(transport.errors.at(-1),/Could not save/);
const revokedTransport=await checkSave({proofs:["bearer",Error("revoked")],mutationError:true});assert.equal(revokedTransport.clear,1);
const changed=await checkSave({proofs:["bearer"],advanceGeneration:true});assert.equal(changed.clear,0);assert.equal(changed.proof,1);
console.log("PASS actual save path clears lost or rotated proof; preserves verified conflict and stale-generation isolation");
