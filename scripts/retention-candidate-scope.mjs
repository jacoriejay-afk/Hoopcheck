#!/usr/bin/env node
// Offline review coverage only. Never authorizes deletion or worker activation.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const sha256 = x => createHash('sha256').update(x).digest('hex');
const validSha = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x);
const nonblank = x => typeof x === 'string' && x.trim().length > 0;
const candidates = /^supabase\/candidates\/.+\.sql$/;
const providers = ['Google Play Publisher / RTDN / PubSub / credential vault'];
export function makeScope(candidate, inventoryBytes, files) {
  if (!validSha(candidate) || !Array.isArray(files) || !files.length) throw Error('Invalid scope');
  const inventory = JSON.parse(inventoryBytes.toString('utf8'));
  if (!nonblank(inventory.version)) throw Error('Invalid inventory version');
  for (const key of ['directForeignKeys','identityLikeColumns','externalSystems']) if (!Array.isArray(inventory[key]) || !inventory[key].length) throw Error('Invalid inventory');
  const seen = new Set();
  const entries = files.map(({path,blob}) => {
    if (typeof path !== 'string' || !candidates.test(path) || path.split('/').some(x=>x==='..'||x==='.') || !validSha(blob) || seen.has(path)) throw Error('Invalid candidate file');
    seen.add(path); return {path,blob};
  }).sort((a,b)=>a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const core = {format:1,candidateCommit:candidate,inventorySha256:sha256(inventoryBytes),inventoryVersion:inventory.version,sqlCandidates:entries,additionalProviders:providers};
  return {...core,scopeSha256:sha256(JSON.stringify(core))};
}
export function template(scope) {
  return {format:1,candidateCommit:scope.candidateCommit,scopeSha256:scope.scopeSha256,policyVersion:null,baselineDecisionEvidence:null,independentTechnicalEvidence:null,independentLegalEvidence:null,ownerEvidence:null,actualCatalogDeltaEvidence:null,sqlReviews:scope.sqlCandidates.map(x=>({...x,reviewEvidence:null,dispositionEvidence:null})),providerReviews:scope.additionalProviders.map(provider=>({provider,reviewEvidence:null,dispositionEvidence:null}))};
}
export function evaluate(scope, plan) {
  if (!plan || plan.format!==1 || plan.candidateCommit!==scope.candidateCommit || plan.scopeSha256!==scope.scopeSha256) throw Error('Stale or invalid review scope');
  const unresolved=[];
  for (const key of ['policyVersion','baselineDecisionEvidence','independentTechnicalEvidence','independentLegalEvidence','ownerEvidence','actualCatalogDeltaEvidence']) if (!nonblank(plan[key])) unresolved.push(key);
  function inspect(expected, rows, label, id, matches) {
    if (!Array.isArray(rows)) throw Error('Invalid review rows');
    const map = new Map(expected.map(x=>[id(x),x])); const seen=new Set();
    for (const row of rows) {
      if (!row || !map.has(id(row)) || seen.has(id(row)) || !matches(map.get(id(row)),row)) throw Error('Unknown, duplicate or changed review row');
      seen.add(id(row)); if (!nonblank(row.reviewEvidence)||!nonblank(row.dispositionEvidence)) unresolved.push(label+":"+id(row));
    }
    for(const key of map.keys()) if(!seen.has(key)) unresolved.push(label+":"+key);
  }
  inspect(scope.sqlCandidates,plan.sqlReviews,'sql',x=>x.path,(a,b)=>a.blob===b.blob);
  inspect(scope.additionalProviders.map(provider=>({provider})),plan.providerReviews,'provider',x=>x.provider,()=>true);
  return {candidateCommit:scope.candidateCommit,scopeSha256:scope.scopeSha256,sqlCandidates:scope.sqlCandidates.length,additionalProviders:scope.additionalProviders.length,unresolved:unresolved.sort(),structurallyComplete:unresolved.length===0,independentApprovalsVerified:false,deletionAuthorized:false,workerActivationAuthorized:false};
}
export function readScope(candidate, cwd=process.cwd()) {
  if(!validSha(candidate)) throw Error('Specify exact commit SHA');
  const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{cwd,maxBuffer:32*1024*1024});
  if(git('rev-parse','--verify',candidate+"^{commit}").toString().trim()!==candidate) throw Error('Candidate mismatch');
  const inventoryBytes=git('show',candidate+":docs/appstore-deletion-schema-inventory.json");
  const files=git('ls-tree','-r','-z',candidate,'--','supabase/candidates').toString().split('\0').filter(Boolean).map(line=>{const m=/^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(line);if(!m) throw Error('Unexpected candidate tree entry');return {blob:m[1],path:m[2]};}).filter(x=>candidates.test(x.path));
  return makeScope(candidate,inventoryBytes,files);
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [candidate,mode,...extra]=process.argv.slice(2); if(!mode||extra.length) throw Error('Usage: exact-commit --scope | --template | plan.json');
    const scope=readScope(candidate);
    if(mode==='--scope') console.log(JSON.stringify(scope,null,2));
    else if(mode==='--template') console.log(JSON.stringify(template(scope),null,2));
    else { const result=evaluate(scope,JSON.parse(readFileSync(mode,'utf8')));console.log(JSON.stringify(result,null,2));process.exitCode=result.structurallyComplete?0:1; }
  }catch(e){console.error('Retention review rejected; no deletion authorized: '+e.message);process.exitCode=2;}
}
