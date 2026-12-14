import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const pglite=process.env.HOOPCHECK_PGLITE_MODULE;
if(!pglite?.startsWith("/"))throw Error("Supply the local PGlite module; hosted databases are never used.");
const {PGlite}=await import(pathToFileURL(pglite).href);
const db=new PGlite();
const sql=readFileSync(new URL("../supabase/candidates/hoopdata_international_schedule_stage_review_only.sql",import.meta.url),"utf8");
const scalar=async(query,values=[]) => Object.values((await db.query(query,values)).rows[0])[0];
try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE TABLE leagues (id uuid PRIMARY KEY, name text, country text, active boolean);
  CREATE TABLE teams (id uuid PRIMARY KEY, name text, active boolean);
  CREATE TABLE fan_live_games (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),team_id uuid,opponent_team_id uuid,
   opponent_name text,status text,scheduled_at timestamptz,league_id uuid,league_name text,country text,
   provider_source text,provider_game_id text,provider_league_id bigint,home_score int,away_score int,started_at timestamptz,ends_at timestamptz,
   UNIQUE(provider_source,provider_game_id));
  GRANT SELECT ON leagues,teams TO service_role;
  GRANT SELECT,INSERT,UPDATE ON fan_live_games TO service_role;
 `);
 await db.exec(sql);
 for(const candidate of ["hoopdata_international_publication_review_only.sql","hoopdata_international_mapped_publication_review_only.sql"]){
   await db.exec(readFileSync(new URL("../supabase/candidates/"+candidate,import.meta.url),"utf8"));
 }
 const slot=await scalar("SELECT floor(extract(epoch FROM clock_timestamp())/21600)::bigint");
 await db.exec("SET ROLE anon");
 await assert.rejects(db.query("SELECT public.hoopdata_claim_international_slot('sportapi',$1)",[slot]),/permission denied/);
 await db.exec("RESET ROLE; SET ROLE authenticated");
 await assert.rejects(db.query("SELECT public.hoopdata_claim_international_slot('sportapi',$1)",[slot]),/permission denied/);
 await db.exec("RESET ROLE; SET ROLE service_role");
 const claim=(provider,s)=>scalar("SELECT public.hoopdata_claim_international_slot($1,$2)",[provider,s]);
 assert.equal(await claim("unsupported",slot),false);
 assert.equal(await claim("sportapi",slot-1),false);
 assert.equal(await claim("sportapi",slot+1),false);
 await db.query("INSERT INTO public.hoopdata_international_fixture_slots VALUES ('sportapi',$1)",[slot-9]);
 assert.deepEqual(await Promise.all([claim("sportapi",slot),claim("sportapi",slot)]),[true,false]);
 assert.equal(await claim("highlightly",slot),true);
 assert.equal(await scalar("SELECT count(*)::int FROM public.hoopdata_international_fixture_slots"),2);
 const todaysDate = await scalar("SELECT ((clock_timestamp() AT TIME ZONE 'UTC')::date)::text");
 const row={provider:"sportapi",leagueId:"7",gameId:"1",homeId:"2",awayId:"3",status:"scheduled",tipoff:todaysDate+"T19:00:00.000Z"};
 const stage=(rows)=>scalar("SELECT public.hoopdata_stage_international_day('sportapi','7',$1,clock_timestamp(),clock_timestamp()+interval '1 hour',$2::jsonb)",[todaysDate,JSON.stringify(rows)]);
 assert.equal(await stage([{...row,score:77}]),false);
 assert.equal(await stage([row,row]),false);
 assert.equal(await stage([row]),true);
 assert.equal(await scalar("SELECT count(*)::int FROM public.hoopdata_international_schedule_stage"),1);
 await db.exec("RESET ROLE");
 const leagueId="11111111-1111-4111-8111-111111111111",homeId="22222222-2222-4222-8222-222222222222",awayId="33333333-3333-4333-8333-333333333333";
 await db.query("INSERT INTO leagues VALUES($1,'Fixture league','Spain',true)",[leagueId]);
 await db.query("INSERT INTO teams VALUES($1,'Home',true),($2,'Away',true)",[homeId,awayId]);
 const future=(await db.query("SELECT clock_timestamp()+interval '1 day' AS time")).rows[0].time.toISOString();
 const futureDay=future.slice(0,10),futureRow={...row,tipoff:future};
 const observation=(await db.query("SELECT clock_timestamp()-interval '1 second' AS time")).rows[0].time.toISOString();
 const expiry=(await db.query("SELECT clock_timestamp()+interval '1 hour' AS time")).rows[0].time.toISOString();
 await db.exec("SET ROLE service_role");
 assert.equal(await scalar("SELECT public.hoopdata_stage_international_day('sportapi','7',$1,$2,$3,$4)",[futureDay,observation,expiry,JSON.stringify([futureRow])]),true);
 const publish=()=>scalar("SELECT public.hoopdata_publish_mapped_schedule_day('sportapi','7',$1,$2,$3)",[futureDay,observation,expiry]);
 assert.deepEqual(await publish(),{state:"league-review-required",published:0,existing:0,updated:0,held:1});
 await db.query("INSERT INTO hoopdata_international_league_map(provider,provider_league_id,canonical_league_id,reviewer_id,evidence,durable_publication_rights_evidence,valid_until,enabled,exclusive_new_fixture) VALUES('sportapi','7',$1,$2,'fixture evidence','fixture rights',$3,true,true)",[leagueId,homeId,expiry]);
 await db.query("INSERT INTO hoopdata_international_team_map(provider,provider_league_id,provider_team_id,team_id,reviewer_id,evidence,valid_until,enabled) VALUES('sportapi','7','2',$1,$1,'home evidence',$3,true),('sportapi','7','3',$2,$1,'away evidence',$3,true)",[homeId,awayId,expiry]);
 assert.deepEqual(await publish(),{state:"processed",published:1,existing:0,updated:0,held:0});
 assert.deepEqual(await publish(),{state:"processed",published:0,existing:1,updated:0,held:0});
 assert.equal(await scalar("SELECT count(*)::int FROM fan_live_games"),1);
 // Existing provider-owned fixture: later observations can move its tipoff or
 // mark it postponed/cancelled without inserting another row.
 const canonicalId=await scalar("SELECT id FROM fan_live_games");
 const changedTip=(await db.query("SELECT ($1::timestamptz+interval '1 day') AS time",[future])).rows[0].time.toISOString();
 const syncChange=async (fixture)=>{
   const at=(await db.query("SELECT clock_timestamp() AS time")).rows[0].time.toISOString();
   const date=fixture.tipoff.slice(0,10);
   assert.equal(await scalar("SELECT public.hoopdata_stage_international_day('sportapi','7',$1,$2,$3,$4)",[date,at,expiry,JSON.stringify([fixture])]),true);
   return scalar("SELECT public.hoopdata_publish_mapped_schedule_day('sportapi','7',$1,$2,$3)",[date,at,expiry]);
 };
 await db.query("SELECT pg_sleep(0.02)");
 assert.deepEqual(await syncChange({...futureRow,tipoff:changedTip}),{state:"processed",published:0,existing:0,updated:1,held:0});
 assert.equal(await scalar("SELECT id FROM fan_live_games"),canonicalId);
 assert.equal(new Date(await scalar("SELECT scheduled_at FROM fan_live_games")).toISOString(),changedTip);
 await db.query("SELECT pg_sleep(0.02)");
 assert.deepEqual(await syncChange({...futureRow,tipoff:changedTip,status:"postponed"}),{state:"processed",published:0,existing:0,updated:1,held:0});
 assert.equal(await scalar("SELECT status FROM fan_live_games"),"postponed");
 await db.query("SELECT pg_sleep(0.02)");
 assert.deepEqual(await syncChange({...futureRow,tipoff:changedTip,status:"cancelled"}),{state:"processed",published:0,existing:0,updated:1,held:0});
 assert.equal(await scalar("SELECT status FROM fan_live_games"),"cancelled");
 await db.query("SELECT pg_sleep(0.02)");
 assert.deepEqual(await syncChange({...futureRow,tipoff:changedTip}),{state:"processed",published:0,existing:0,updated:0,held:1});
 assert.equal(await scalar("SELECT count(*)::int FROM fan_live_games"),1);
 console.log("PASS disposable PostgreSQL: provider-owned fixture changes retain identity; cancelled fixtures cannot silently reopen");
 console.log("PASS disposable PostgreSQL: mapped publication stays unapproved without reviewed maps and reuses exact UUID on replay");
 console.log("PASS disposable PostgreSQL: service-only durable claims, repeat no-op, separate providers, valid normalized stages only");
}finally{await db.close();}
