import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { buildReviewedAliasOverlay } from './build25-club-crosswalk.mjs';
import { pairFingerprint } from './directory-duplicate-pair-plan.mjs';
const read = path=>readFileSync(new URL('../'+path, import.meta.url));
const get = path=>JSON.parse(read(path));
const base='data/directory/reconciliation/';
const registry=get(base+'build25-club-crosswalk-20261214.json');
const manifest=get(base+'db-name-match.json');
assert.equal(registry.approved_pairs.length,0);
assert.equal(registry.writes_authorized,false);
assert.equal(registry.clubs.length,4);
for (const club of registry.clubs.filter(c=>c.recorded_match)) {
 const entry=club.recorded_match;
 const part=manifest.parts[entry.part-1];
 const index=read(part.path);
 const blob=createHash('sha1').update('blob '+index.length+'\0').update(index).digest('hex');
 assert.equal(blob,entry.blob);
 assert.equal(blob,part.source_index_blob);
 assert.equal(JSON.parse(index).rows[entry.ordinal].name,club.name);
 assert.deepEqual(part.matches.find(([ord])=>ord===entry.ordinal)[1],club.candidate_ids);
}
const noOp=buildReviewedAliasOverlay(registry,[]);
assert.deepEqual(noOp.forward,[]);
assert.equal(noOp.before_sha256,noOp.after_sha256);
assert.equal(noOp.writeAuthorized,false);

const [club]=registry.clubs;
const [a,b]=club.candidate_ids;
const [keep,duplicate]=[{id:a,name:club.name,country:'Türkiye',city:'Ankara',basketball_type:'mens',active:true,source_id:'trusted',external_id:'01'},{id:b,name:club.labels[2],country:'Turkey',city:'Ankara',basketball_type:'mens',active:false,source_id:'trusted',external_id:'01'}];
const approval={clubKey:club.key,approvedAliasOverlay:true,keepId:a,retireId:b,labels:[club.labels[1]],
 approvalRef:'fixture approval',reviewerId:'fixture reviewer',evidenceRef:'fixture provider record',referenceReviewRef:'fixture references inspected',squadSeasonRef:'fixture same side and season',survivorReason:'fixture established profile',
 snapshotFingerprint:pairFingerprint(keep,duplicate),identityConfirmed:true,distinctSquadExcluded:true};
const stage=(decisions,rows=[keep,duplicate], prior=[],opts={completeLane:true})=>buildReviewedAliasOverlay({...registry,approved_pairs:decisions},rows,prior,opts);
assert.throws(()=>stage([approval],[keep,duplicate],[],{completeLane:false}));
assert.throws(()=>stage([{...approval,retireId:'id-by-name'}]));
assert.throws(()=>stage([{...approval,approvedAliasOverlay:false}]));
assert.throws(()=>stage([{...approval,labels:['speculative alias']}]));
assert.throws(()=>stage([approval,{...approval,keepId:b,retireId:a}]));
assert.throws(()=>stage([approval],[keep,{...duplicate,city:'Istanbul'}]));
assert.throws(()=>stage([approval],[keep,{...duplicate,basketball_type:'womens'}]));
assert.throws(()=>stage([approval],[keep,{...duplicate,league_name:'unrelated',external_id:'02'}]));
assert.throws(()=>stage([approval],[keep,duplicate,{...duplicate,id:'f449af8c-97f1-49fb-adca-4c66d096d3d4',name:club.labels[1]}]));
const previous=[{label:'Other Club',country:'France',side:'womens',canonicalId:'80161595-aad0-44fa-948d-c0255b172a05',pairedId:'f449af8c-97f1-49fb-adca-4c66d096d3d4'}];
const snapshot=JSON.stringify({keep,duplicate,previous});
const overlay=stage([approval],[keep,duplicate],previous);
assert.equal(overlay.forward.length,2);
assert.deepEqual(overlay.rollback,previous);
assert.notEqual(overlay.before_sha256,overlay.after_sha256);
assert.equal(overlay.writeAuthorized,false);
assert.equal(overlay.forward.find(a=>a.label===club.labels[1]).canonicalId,keep.id);
assert.equal(JSON.stringify({keep,duplicate,previous}),snapshot);
assert.throws(()=>stage([approval],[keep,duplicate],overlay.forward));
console.log('PASS Build 25 read-only crosswalk: pinned IDs, zero approved pairs, exact UID approval, stale/ambiguous refusal, and offline overlay rollback');
