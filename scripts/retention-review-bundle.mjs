#!/usr/bin/env node
// Offline only. Combines the existing inventory and candidate-scope reviews.
// A complete structure is not a verified signature, legal decision or authorization.
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readScope,template,evaluate} from './retention-candidate-scope.mjs';
const dir=dirname(fileURLToPath(import.meta.url));
const nonblank=v=>typeof v==='string'&&v.trim().length>0;
export function createBundle(scope,baseTemplate){
  if(baseTemplate.inventorySha256!==scope.inventorySha256||baseTemplate.inventoryVersion!==scope.inventoryVersion)throw Error('Inventory mismatch');
  return {format:1,candidateCommit:scope.candidateCommit,baseline:{...baseTemplate,candidateCommit:scope.candidateCommit},supplement:template(scope)};
}
export function checkBundle(scope,bundle,baseTemplate,runBase){
  const b=bundle?.baseline,s=bundle?.supplement;
  if(bundle?.format!==1||bundle.candidateCommit!==scope.candidateCommit||b?.candidateCommit!==scope.candidateCommit||s?.candidateCommit!==scope.candidateCommit||b.inventorySha256!==scope.inventorySha256||b.inventoryVersion!==scope.inventoryVersion||b.format!==1||b.policyVersion!==s.policyVersion)throw Error('Mismatched candidate, inventory or policy version');
  const supplemental=evaluate(scope,s);
  const expected=new Set(baseTemplate.decisions.map(x=>x.key)),seen=new Set();
  if(!Array.isArray(b.decisions))throw Error('Invalid baseline decisions');
  for(const row of b.decisions){if(!row||!expected.has(row.key)||seen.has(row.key))throw Error('Unknown or duplicate baseline decision');seen.add(row.key);}
  const missing=[...expected].filter(key=>!seen.has(key));
  let baseline;
  if(!nonblank(b.policyVersion)||!nonblank(b.reviewEvidence)){
    baseline={inventoryEntries:expected.size,missing,unresolved:[...seen].sort(),structurallyComplete:false,deletionAuthorized:false,workerActivationAuthorized:false};
  }else{
    baseline=runBase(b);
    if(baseline.inventoryEntries!==expected.size||baseline.deletionAuthorized!==false||baseline.workerActivationAuthorized!==false||typeof baseline.structurallyComplete!=='boolean'||!Array.isArray(baseline.missing)||!Array.isArray(baseline.unresolved))throw Error('Invalid baseline result');
  }
  return {candidateCommit:scope.candidateCommit,scopeSha256:scope.scopeSha256,baseline,supplemental,structurallyComplete:baseline.structurallyComplete&&supplemental.structurallyComplete,independentApprovalsVerified:false,deletionAuthorized:false,workerActivationAuthorized:false};
}
export function runReview(candidate,mode,cwd=process.cwd()){
  const scope=readScope(candidate,cwd);
  const inventory=execFileSync('git',['--no-replace-objects','show',candidate+':docs/appstore-deletion-schema-inventory.json'],{cwd,maxBuffer:32*1024*1024});
  const temp=mkdtempSync(join(tmpdir(),'hoopcheck-retention-review-'));
  try{
    const inv=join(temp,'inventory.json'),plan=join(temp,'plan.json');
    writeFileSync(inv,inventory,{mode:0o600});
    const invoke=arg=>{
      const result=spawnSync(process.execPath,[join(dir,'step2-deletion-retention-preflight.mjs'),inv,arg],{cwd,encoding:'utf8',maxBuffer:16*1024*1024});
      if(result.error||result.signal||![0,1].includes(result.status))throw Error('Baseline preflight rejected inputs');
      return JSON.parse(result.stdout);
    };
    const baselineTemplate=invoke('--template');
    if(mode==='--template')return createBundle(scope,baselineTemplate);
    return checkBundle(scope,JSON.parse(readFileSync(mode,'utf8')),baselineTemplate,b=>{writeFileSync(plan,JSON.stringify(b),{mode:0o600});return invoke(plan);});
  }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const [candidate,mode,...extra]=process.argv.slice(2);if(!mode||extra.length)throw Error('Usage: exact-commit --template | bundle.json');const result=runReview(candidate,mode);console.log(JSON.stringify(result,null,2));if(mode!=='--template')process.exitCode=result.structurallyComplete?0:1;}
  catch(e){console.error('Retention bundle rejected; no deletion authorized: '+e.message);process.exitCode=2;}
}
