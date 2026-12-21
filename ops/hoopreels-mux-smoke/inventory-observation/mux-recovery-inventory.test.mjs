import test from 'node:test';import assert from 'node:assert/strict';import {verifyTestMuxInventory} from './mux-recovery-inventory.mjs';
const reference='hc-reel-direct:54acd730-37b6-4cc8-8843-3a6c78204ef6';
const identity={organization_name:'HoopCheck',environment_name:'HoopCheck Test',environment_type:'development',environment_id:'imgi34'};
function transport({wrong=false,match=false,changed=false,missing=false,full=false,badCursor=false}={}){
 let reads=0;const calls=[];
 const request=async(url,opts)=>{calls.push({url,method:opts.method});assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
 const u=new URL(url);assert.equal(u.hostname,'api.mux.com');
 if(u.pathname==='/system/v1/whoami')return Response.json({data:wrong?{...identity,environment_id:'production'}:identity});
 const upload=u.pathname==='/video/v1/uploads';assert.ok(upload||u.pathname==='/video/v1/assets');const page=Number(u.searchParams.get('page'));assert.equal(u.searchParams.get('limit'),'25');
 if(full)return Response.json({data:Array.from({length:25},(_,i)=>({id:'record_'+page+'_'+String(i).padStart(3,'0'),status:'ready',new_asset_settings:{},passthrough:null}))});
 if(upload){reads++;const data=missing?[{id:'upload_123',status:'waiting'}]:[{id:'upload_123',status:changed&&reads===2?'cancelled':'asset_created',new_asset_settings:{passthrough:match?reference:null}}];return Response.json({data,...(badCursor?{has_more:true}:{})});}
 return Response.json({data:[{id:'asset_1234',status:'ready',passthrough:null}]});
 };return {request,calls};
}
const run=r=>verifyTestMuxInventory({tokenId:'test-only-key',tokenSecret:'fake-only',request:r});
test('stable two complete snapshots, exact absence only signals hold',async()=>{const {request,calls}=transport();const r=await run(request);assert.equal(r.state,'exact_reference_not_listed_hold');assert.equal(r.assetCount,1);assert.equal(r.uploadCount,1);assert.equal(r.exactUploadMatches,0);assert.equal(calls.length,8);assert.equal(JSON.stringify(r).includes('upload_123'),false);});
test('exact old reference present cannot authorize recovery',async()=>{assert.equal((await run(transport({match:true}).request)).state,'exact_reference_present_hold');});
test('production or wrong provider identity fails before list reads',async()=>{const t=transport({wrong:true});await assert.rejects(run(t.request));assert.equal(t.calls.length,1);});
test('inventory drift, absent settings, contradictory pagination or exhausted bound all fail closed',async()=>{for(const o of [{changed:true},{missing:true},{badCursor:true},{full:true}])await assert.rejects(run(transport(o).request));});
