import test from 'node:test';
import assert from 'node:assert/strict';
import {createStorySupplementalNativeBroker} from '../lib/hoopfeed/story-supplemental-native-broker.mjs';
import {createStorySupplementalReservation} from '../lib/hoopfeed/story-supplemental-provider.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function setup(){const calls=[],identity={permit_id:id(1),job_id:id(2),scan_id:id(3),fence:id(4),video_sha256:'a'.repeat(64),thumbnail_sha256:'b'.repeat(64),source_sha256:'c'.repeat(64)};
 const q=role=>async(statement,params)=>{calls.push({role,statement,params});return {rows:[{accepted:true}]};};
 const opts={identity,executorQuery:q('executor'),stopperQuery:q('stopper'),machineQuery:q('moderator'),readExact:async()=>({}),readMuxEvidence:async()=>({}),readCaption:async()=>({}),assertRoleBinding:async()=>true};
 return {calls,identity,opts};}
test('native role separation, parameterized begin/current/stop/finish, held only',async()=>{const {calls,identity,opts}=setup(),b=createStorySupplementalNativeBroker(opts);
 assert.equal(await b.begin(identity),true);assert.equal(await b.assertScanCurrent(identity),true);assert.equal(await b.stop(identity),true);assert.equal(await b.finishMachineScan({...identity,visual:'incomplete',audio:'no_audio',evidence_sha256:'d'.repeat(64)}),true);
 assert.deepEqual(calls.map(c=>c.role),['executor','executor','stopper','moderator']);assert.equal(calls[0].params[0],identity.permit_id);assert.equal(calls[3].params[6],'incomplete');
 assert.equal(await b.finishMachineScan({...identity,visual:'clear',audio:'no_audio',evidence_sha256:'d'.repeat(64)}),false);assert.equal(calls.length,4);});
test('wrong identity, missing role binding, repeated query handles denied',async()=>{const {calls,identity,opts}=setup(),b=createStorySupplementalNativeBroker(opts);assert.equal(await b.begin({...identity,scan_id:id(9)}),false);assert.equal(calls.length,0);assert.throws(()=>createStorySupplementalNativeBroker({...opts,stopperQuery:opts.executorQuery}));const denied=createStorySupplementalNativeBroker({...opts,assertRoleBinding:async()=>false});assert.equal(await denied.stop(identity),false);assert.equal(calls.length,0);});
test('only exact bound parameterized reserve/settle SQL accepted',async()=>{const {calls,identity,opts}=setup(),b=createStorySupplementalNativeBroker(opts),r=createStorySupplementalReservation(b.querySupplemental),x={...identity,sequence:1,input_sha256:'d'.repeat(64),input_type:'text'};
 assert.equal(await r.reserve(x),true);assert.equal(await r.settle({...x,state:'no_signal',receipt_sha256:'e'.repeat(64)}),true);assert.equal(await r.reserve({...x,permit_id:id(99)}),false);assert.deepEqual(await b.querySupplemental('select anything',[]),{rows:[{accepted:false}]});assert.equal(calls.length,2);});
test('caption reservation stores only digest of exact bound track',async()=>{const {calls,identity,opts}=setup(),b=createStorySupplementalNativeBroker(opts),caption={...identity,mux_evidence_sha256:'d'.repeat(64),asset_id:'asset123456',track_id:'track12345',playback_id:'playback123',language:'en',duration_ms:1000,expires_at:new Date(5000).toISOString()};
 assert.equal(await b.reserveCaptionRead(identity,caption),true);assert.match(calls[0].params[4],/^[0-9a-f]{64}$/);assert.equal(calls[0].params.length,5);assert.ok(!JSON.stringify(calls).includes('playback123'));assert.equal(await b.reserveCaptionRead(identity,{...caption,fence:id(9)}),false);});
