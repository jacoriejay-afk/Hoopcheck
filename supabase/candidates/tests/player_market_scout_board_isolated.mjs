import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.MARKET_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const s="hoopcheck_player_market";
const x=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const [A,B,C,D,E,F,G]=[1,2,3,4,5,6,7].map(x);
const q=(text)=>db.exec(text);
const call=async(input)=>(await db.query("select public.player_market_execute($1::jsonb) as result",[JSON.stringify(input)])).rows[0].result;
const actor=async(id,role="authenticated")=>{await q("reset role");await db.query("select set_config('fixture.actor',$1,false)",[id]);await q("set role "+role);};
const deny=(p,code="42501")=>assert.rejects(p,{code});
const sql=await readFile(new URL("../player_market_scout_board_review_only.sql",import.meta.url),"utf8");
try {
 await q(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE ROLE hoopcheck_market_executor NOLOGIN;
 GRANT hoopcheck_market_executor TO postgres;
 CREATE SCHEMA ${s};
 GRANT USAGE ON SCHEMA ${s} TO hoopcheck_market_executor;
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,username text,display_name text,position text,years_pro int,profile_visibility text,role text,premium boolean DEFAULT true,enabled boolean DEFAULT true);
 CREATE TABLE ${s}.availability(player_id uuid primary key,available_from date,expires_at timestamptz,preferred_regions text[]);
 CREATE TABLE ${s}.saved_players(user_id uuid,player_id uuid,saved_at timestamptz,primary key(user_id,player_id));
 CREATE TABLE ${s}.blocks(a uuid,b uuid);
 CREATE TABLE ${s}.quota_hits(action text);
 ALTER TABLE ${s}.saved_players ENABLE ROW LEVEL SECURITY;
 ALTER TABLE ${s}.saved_players FORCE ROW LEVEL SECURITY;
 CREATE POLICY fixture_executor ON ${s}.saved_players FOR SELECT TO hoopcheck_market_executor
  USING(user_id=nullif(current_setting('fixture.actor',true),'')::uuid);
 GRANT SELECT ON public.profiles,${s}.availability,${s}.blocks,${s}.saved_players TO hoopcheck_market_executor;
 GRANT INSERT ON ${s}.quota_hits TO hoopcheck_market_executor;
 CREATE FUNCTION ${s}.actor() RETURNS uuid LANGUAGE sql STABLE AS $a$
  SELECT id FROM public.profiles WHERE id=nullif(current_setting('fixture.actor',true),'')::uuid AND enabled
 $a$;
 CREATE FUNCTION ${s}.caller_has_active_premium() RETURNS boolean LANGUAGE sql STABLE AS $a$
  SELECT coalesce((SELECT premium FROM public.profiles WHERE id=nullif(current_setting('fixture.actor',true),'')::uuid),false)
 $a$;
 CREATE FUNCTION ${s}.eligible(p_id uuid,p_roles text[]) RETURNS boolean LANGUAGE sql STABLE AS $a$
  SELECT EXISTS(SELECT FROM public.profiles p WHERE p.id=p_id AND p.role=ANY(p_roles) AND p.enabled)
 $a$;
 CREATE FUNCTION ${s}.unblocked(v uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $a$
  SELECT NOT EXISTS(SELECT FROM ${s}.blocks x WHERE (x.a=v AND x.b=p) OR (x.b=v AND x.a=p))
 $a$;
 CREATE FUNCTION ${s}.consume_operation_quota(p_action text) RETURNS boolean LANGUAGE plpgsql AS $a$
 BEGIN INSERT INTO ${s}.quota_hits VALUES(p_action);RETURN p_action='discover';END $a$;
 CREATE FUNCTION ${s}.execute_operation(p_operation jsonb) RETURNS jsonb LANGUAGE sql AS $a$
  SELECT jsonb_build_object('existing',p_operation->>'action')
 $a$;
 CREATE FUNCTION public.player_market_execute(p_operation jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $a$
BEGIN
 IF NOT hoopcheck_player_market.caller_has_active_premium() THEN
  RAISE EXCEPTION 'Player Market requires an active Premium membership' USING ERRCODE='42501';
 END IF;
 RETURN hoopcheck_player_market.execute_operation(p_operation);
END
$a$;
 ALTER FUNCTION public.player_market_execute(jsonb) OWNER TO hoopcheck_market_executor;
 REVOKE ALL ON FUNCTION public.player_market_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
 GRANT EXECUTE ON FUNCTION public.player_market_execute(jsonb) TO authenticated;
 INSERT INTO public.profiles(id,username,display_name,position,years_pro,profile_visibility,role) VALUES
 ('${A}','club-insider','Club Insider',null,null,'public','scout'),
 ('${B}','club-insider','Club Insider',null,null,'public','agent'),
 ('${C}','pro-hooper','Pro Hooper','PG',4,'public','player'),
 ('${D}','pro-hooper','Pro Hooper','C',2,'public','player'),
 ('${E}','pro-hooper','Pro Hooper','PG',3,'private','player'),
 ('${F}','pro-hooper','Pro Hooper','PG',3,'public','player'),
 ('${G}','pro-hooper','Pro Hooper','PG',5,'public','player');
 INSERT INTO ${s}.availability VALUES
 ('${C}',current_date,now()+interval '1 day',ARRAY['Europe']),
 ('${D}',current_date+2,now()+interval '3 days',ARRAY['Global']),
 ('${E}',current_date,now()+interval '1 day',ARRAY['Europe']),
 ('${F}',current_date-2,now()-interval '1 day',ARRAY['Europe']),
 ('${G}',current_date,now()+interval '1 day',ARRAY['Europe']);
 INSERT INTO ${s}.blocks VALUES ('${G}','${A}');
 INSERT INTO ${s}.saved_players VALUES
 ('${A}','${C}',now()),('${A}','${E}',now()),('${A}','${F}',now()),('${A}','${G}',now()),
 ('${B}','${D}',now());
 `);
 // The exact production dispatcher digest must reject a synthetic dispatcher.
 // Roll that transaction back before substituting only this fixture's known digest.
 await assert.rejects(q(sql),/baseline drift/);await q("rollback");
 const fixtureMd5=(await db.query("select md5(prosrc) as digest from pg_proc where oid=to_regprocedure('hoopcheck_player_market.execute_operation(jsonb)')")).rows[0].digest;
 await q(sql.replace("60864abae92189963b5303c70ea59fea",fixtureMd5));
 const board={action:"my_board",offset:0};
 const ids=rows=>rows.map(r=>r.player_id);
 await actor(A);await deny(call(board));assert.deepEqual(await call({action:"discover"}),{existing:"discover"});
 await q(`reset role;update ${s}.scout_board_config set enabled=true`);
 await actor(A);
 const boardRows=await call(board);
 assert.deepEqual(ids(boardRows),[C]);
 assert.deepEqual(Object.keys(boardRows[0]).sort(),["available_from","display_name","expires_at","player_id","position","saved_at","username","years_pro"]);
 const today=(await db.query("select current_date::text as d")).rows[0].d;
 assert.deepEqual(ids(await call({action:"scout_players",offset:0,position:"PG",region:"Europe",availableBy:today})),[C]);
 assert.deepEqual(await call({action:"scout_players",offset:0,position:"C",region:"",availableBy:today}),[]);
 assert.deepEqual(ids(await call({action:"scout_players",offset:1,position:"",region:"",availableBy:null})),[D]);
 await deny(call({...board,owner:B}),"22023");
 await deny(call({action:"scout_players",offset:0,position:"",region:"",availableBy:"2026-02-30"}),"22023");
 await deny(db.query(`select * from ${s}.saved_players`));
 await actor(B);assert.deepEqual(ids(await call(board)),[D]);
 await actor(C);await deny(call(board));
 await actor(B,"anon");await deny(call(board));
 await q(`reset role;update public.profiles set premium=false where id='${B}'`);
 await actor(B);await deny(call(board));
 await q(`reset role;update public.profiles set enabled=false where id='${A}'`);
 await actor(A);await deny(call(board));
 await q("reset role");
 const quota=(await db.query(`select distinct action from ${s}.quota_hits`)).rows;
 assert.deepEqual(quota,[{action:"discover"}]);
 console.log("PASS: default off, Premium/session/recruiter, own board, privacy/consent/blocks, input/filter/paging, preserved gateway and shared quota");
} finally {await db.close();}
