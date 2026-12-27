// Source-only exact origin guard for the composed notification rollout. It never
// executes SQL itself or changes a helper. The second accepted pair is the
// previously approved default-dark Follow content pack, not arbitrary drift.
const author = "private.hoopfeed_can_read_author(uuid)";
const post = "private.hoopfeed_can_read_post_author(uuid,boolean)";
const legacy = ["92f7b69a06a0342dc8d023e84f37e399","7d34263290816772c2bb32a89aedd139"];
const dormant = ["0bf6843b9c14b988a38b2ce6908ea0c3","8b1eb92dc66ae56f511c7985e5888f3e"];
const bodyHash = sig => "(SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('"+sig+"'))";
const oldCheck = sig => " OR "+bodyHash(sig)+" IS DISTINCT FROM '"+legacy[sig===author?0:1]+"'";
const aclExpr = (sig, acl, digest) => "NOT EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('"+sig+"')"+
 " AND p.proowner='postgres'::regrole AND p.prosecdef AND p.provolatile='s'"+
 " AND p.proconfig=ARRAY['search_path=\"\"']::text[] AND p.proacl::text='"+acl+"'"+
 (digest?" AND md5(p.prosrc)='"+digest+"'":"")+")";
const userAcl = "{postgres=X/postgres,authenticated=X/postgres}";
const latchAcl = "{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}";
const ownerAcl = "{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}";

// Both exact bodies must belong to the same origin. In the wrapped branch,
// independently pin the conjunctive owner helper and both latch functions;
// accept only a genuinely never-enabled empty registry, locked until rollback
// or separately reviewed commit. No missing helper/unknown latch fallback.
export function reviewedFollowOriginGuard() {
 return "DO $notification_follow_origin$\nDECLARE a text; b text; dark boolean;\nBEGIN\n"+
  " a := "+bodyHash(author)+";\n b := "+bodyHash(post)+";\n"+
  " IF "+aclExpr(author,userAcl)+" OR "+aclExpr(post,userAcl)+" THEN RAISE EXCEPTION 'Notification Follow metadata drift'; END IF;\n"+
  " IF a='"+legacy[0]+"' AND b='"+legacy[1]+"' THEN\n"+
  "  IF to_regnamespace('hoopcheck_follow_private') IS NOT NULL OR to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL OR to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NOT NULL OR to_regprocedure('public.hoopcheck_account_privacy_enabled()') IS NOT NULL THEN RAISE EXCEPTION 'Notification Follow mixed origin'; END IF;\n"+
  " ELSIF a='"+dormant[0]+"' AND b='"+dormant[1]+"' THEN\n"+
  "  IF "+aclExpr("private.hoopcheck_content_owner_allowed(uuid)",ownerAcl,"51d4d5a2c56b677102ff9af5ca3c3e00")+
  " OR "+aclExpr("public.hoopcheck_account_privacy_policy_active()",latchAcl,"6f6ec5a0e1acd9f83fc5296e5f549754")+
  " OR "+aclExpr("public.hoopcheck_account_privacy_enabled()",latchAcl,"4f6883f925b6f35e15bdd75db0bbfc52")+
  " OR to_regclass('hoopcheck_follow_private.config') IS NULL OR to_regclass('hoopcheck_follow_private.account_modes') IS NULL OR to_regclass('hoopcheck_follow_private.requests') IS NULL THEN RAISE EXCEPTION 'Notification Follow dark dependency drift'; END IF;\n"+
  "  EXECUTE 'LOCK TABLE hoopcheck_follow_private.config, hoopcheck_follow_private.account_modes, hoopcheck_follow_private.requests IN SHARE MODE';\n"+
  "  EXECUTE 'SELECT (SELECT count(*)=1 AND bool_and(singleton IS TRUE AND enabled IS FALSE AND ever_enabled IS FALSE) FROM hoopcheck_follow_private.config) AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes) AND NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests) AND public.hoopcheck_account_privacy_policy_active() IS FALSE' INTO dark;\n"+
  "  IF dark IS DISTINCT FROM true THEN RAISE EXCEPTION 'Notification Follow policy no longer default-dark'; END IF;\n"+
  " ELSE RAISE EXCEPTION 'Notification Follow body origin drift'; END IF;\nEND $notification_follow_origin$;\n";
}

export function reconcileExactFollowOrigin(sql) {
 // Pinned raw candidate bytes still contain exactly the reviewed old checks.
 // Replace them only with one stricter coherent-origin preflight in the same
 // transaction; all other candidate guards and runtime SQL remain identical.
 for(const sig of [author,post]) {
  const needle=oldCheck(sig);
  if(sql.split(needle).length!==2) throw Error("Expected exact old Follow guard: "+sig);
  sql=sql.replace(needle,"\n -- Exact coherent Follow origin verified by the preceding guard.");
 }
 const marker="DO $guard$";
 if(sql.split(marker).length!==2) throw Error("Expected exact candidate guard");
 return sql.replace(marker,reviewedFollowOriginGuard()+marker);
}
