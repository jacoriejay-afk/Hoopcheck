#!/usr/bin/env node
'use strict';
/* eslint-disable @typescript-eslint/no-require-imports -- This offline directory utility is an explicit CommonJS entry point. */
// Generates SELECT-only PostgreSQL preflight from explicitly reviewed approvals.
// Usage: node data/directory/reconciliation/build-import-preflight.cjs approvals.json > preflight.sql
// No database connection or production writes. No default approval file.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
function compile(queue, approvals) {
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const clean=s=>typeof s==="string"&&s.trim()===s&&s.length>0&&s.length<=300&&!/[\u0000-\u001f\u007f]/.test(s);
  const https=s=>typeof s==="string"&&/^https:\/\/[^/\s]+(?:\/[^\s]*)?$/.test(s)&&s.length<=2048;
  const key=s=>s.normalize("NFKD").toLowerCase().replace(/\p{M}/gu,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const country=s=>({"chinese taipei":"taiwan","czechia":"czech republic","turkiye":"turkey"}[key(s)]??key(s));
  const sql=s=>"'"+s.replace(/'/g,"''")+"'";
  check(queue.version===1&&queue.status==="review_only_no_team_insert_authorization","Unexpected queue");
  check(approvals.version===1&&approvals.status==="source_and_identity_review_completed"&&Array.isArray(approvals.entries)&&approvals.entries.length>0,"Explicit nonempty reviewed approvals required");
  const available=new Map(queue.priority_queue.map(r=>[r.ref.join(":"),r]));
  const used=new Set(), identities=new Set(), rows=[];
  for(const a of approvals.entries){
    check(Array.isArray(a.ref)&&a.ref.length===2&&a.ref.every(Number.isInteger),"Invalid reference");
    const ref=a.ref.join(":");const r=available.get(ref);
    check(r&&!used.has(ref),"Unknown, non-priority or repeated reference "+ref);used.add(ref);
    check(a.source_confirmed===true&&a.identity_confirmed===true&&a.season_confirmed===true&&a.league_confirmed===true,"Missing explicit review "+ref);
    check(clean(a.canonical_name)&&clean(a.reviewer)&&typeof a.reviewed_on==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(a.reviewed_on)&&Number.isFinite(Date.parse(a.reviewed_on))&&new Date(a.reviewed_on).toISOString().slice(0,10)===a.reviewed_on&&https(a.evidence_url),"Invalid review evidence "+ref);
    check(Array.isArray(a.aliases)&&a.aliases.length<=20&&a.aliases.every(clean),"Invalid aliases "+ref);
    const aliases=[...new Set([r.name,a.canonical_name,...a.aliases].map(key))];
    check(aliases.every(x=>x.length>=2),"Empty or weak identity key "+ref);
    for(const n of aliases){const identity=[country(r.country),r.gender,n].join("|");check(!identities.has(identity),"Overlapping approved identities "+ref);identities.add(identity);}
    let league;
    if(r.league_plan!==null){
      const p=queue.league_plans[r.league_plan];check(p&&p.gender===r.gender&&p.season===r.season,"Invalid or future league plan "+ref);
      league={name:p.name,country:p.country,id:"",table:r.gender==="womens"?"womens_leagues":"leagues",season:p.season};
    } else{
      check(r.existing_league_candidates.length===1,"Ambiguous existing league "+ref);
      const p=r.existing_league_candidates[0];check(p.table===(r.gender==="womens"?"womens_leagues":"leagues")&&/^[0-9a-f-]{36}$/i.test(p.id),"Incorrect league reference "+ref);
      league={name:r.competition,country:r.country,id:p.id,table:p.table,season:r.season};
    }
    rows.push({ref,r,a,aliases,league});
  }
  const values=rows.map(({ref,r,a,aliases,league:l})=>"("+[ref,r.country,r.gender,a.canonical_name,r.season,l.country,l.name,l.id,l.table,a.evidence_url].map(sql).join(",")+",ARRAY["+aliases.map(sql).join(",")+"]::text[])").join(",\n");
  const norm=s=>`trim(regexp_replace(regexp_replace(lower(normalize(${s}, NFKD)), '[̀-ͯ]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))`;
  const nc=s=>`case ${norm(s)} when 'chinese taipei' then 'taiwan' when 'czechia' then 'czech republic' when 'turkiye' then 'turkey' else ${norm(s)} end`;
  return `-- READ ONLY. No inserts or updates. Recheck reviewed candidates on the current database.\n-- Results are advisory; no-match is not proof of identity. Never auto-activate.\nwith candidates(ref,country,gender,name,season,league_country,league_name,league_id,league_table,evidence,aliases) as (values\n${values}\n), teams_all as (\n select id,name,country,basketball_type as gender from public.teams\n union all select id,name,country,'womens' from public.womens_teams\n), leagues_all as (\n select id,name,country,basketball_type as gender,season,active,'leagues' as tbl from public.leagues\n union all select id,name,country,'womens',null,active,'womens_leagues' from public.womens_leagues\n), name_conflicts as (\n select c.ref,count(distinct t.id) as conflicts\n from candidates c join teams_all t on c.gender=t.gender and ${nc("c.country")}=${nc("t.country")}\n where exists(select 1 from unnest(c.aliases) as a(k) where ${norm("t.name")}=a.k or (least(length(${norm("t.name")}),length(a.k))>=6 and (strpos(' '||${norm("t.name")}||' ',' '||a.k||' ')>0 or strpos(' '||a.k||' ',' '||${norm("t.name")}||' ')>0))) group by c.ref\n), league_matches as (\n select c.ref,count(distinct l.id) as matches\n from candidates c join leagues_all l on l.gender=c.gender and l.tbl=c.league_table and ${nc("l.country")}=${nc("c.league_country")} and l.active is true and (l.tbl='womens_leagues' or l.season=c.season)\n and ((c.league_id<>'' and l.id::text=c.league_id) or (c.league_id='' and ${norm("l.name")}=${norm("c.league_name")})) group by c.ref\n)\nselect c.ref,c.name,c.country,c.gender,c.evidence,coalesce(n.conflicts,0) as name_conflicts,coalesce(l.matches,0) as league_matches,\n case when coalesce(n.conflicts,0)>0 then 'hold_identity_conflict' when coalesce(l.matches,0)<>1 then 'hold_league_missing_or_ambiguous' else 'eligible_for_isolated_rehearsal_review' end as preflight_result\nfrom candidates c left join name_conflicts n using(ref) left join league_matches l using(ref) order by c.ref;\n`;
}
if(require.main===module){
 try{
  if(process.argv.length!==3)throw Error('Usage: node build-import-preflight.cjs approvals.json');
  const bytes=fs.readFileSync(path.join(__dirname,'consolidated-import-queue.json'));
  const hash=crypto.createHash('sha1').update('blob '+bytes.length+'\\0'.replace('\\0','\0')).update(bytes).digest('hex');
  if(hash!=='f7e691ff569607cf398531497d4ec1b52bfe5ab2')throw Error('Pinned queue Git blob hash mismatch');
  const queue=JSON.parse(bytes.toString('utf8'));
  const approvals=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  process.stdout.write(compile(queue,approvals));
 }catch(e){process.stderr.write(String(e.message)+'\n');process.exitCode=1;}
}
module.exports={compile};
