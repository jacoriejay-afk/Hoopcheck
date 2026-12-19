import test from 'node:test';
import assert from 'node:assert/strict';
import {adminPushPayload,sendAdminPush,checkAdminPushReceipt} from '../lib/admin-ops/push-delivery.ts';
const token='ExpoPushToken[abcdefghijklmnopqrstuv]';
const ticket='11111111-1111-4111-8111-111111111111';
const reply=(data,status=200)=>async()=>new Response(JSON.stringify(data),{status});
test('generic lock-screen payload exposes no report or identity',()=>{
 const payload=adminPushPayload(token);assert.deepEqual(payload.data,{kind:'admin_alert'});assert.equal(payload.ttl,300);assert.throws(()=>adminPushPayload('bad'));
});
test('no network call with absent provider secret or invalid destination',async()=>{
 const transport=async()=>{throw Error('unexpected request')};
 assert.deepEqual(await sendAdminPush(token,'',transport),{state:'cancelled'});assert.deepEqual(await sendAdminPush('bad','secret',transport),{state:'cancelled'});
});
test('accepted ticket is not claimed as device delivery',async()=>{
 assert.deepEqual(await sendAdminPush(token,'secret',reply({data:{status:'ok',id:ticket}})),{state:'accepted',ticket});
 assert.deepEqual(await sendAdminPush(token,'secret',reply({data:[{status:'ok',id:ticket}]})),{state:'accepted',ticket});
});
test('invalid token and explicit throttle distinguished from uncertain sends',async()=>{
 for(const [error,state] of [['DeviceNotRegistered','invalid_token'],['MessageRateExceeded','retry'],['InvalidCredentials','cancelled']]) assert.deepEqual(await sendAdminPush(token,'secret',reply({data:{status:'error',details:{error}}})),{state});
 assert.deepEqual(await sendAdminPush(token,'secret',reply({},429)),{state:'retry'});
 assert.deepEqual(await sendAdminPush(token,'secret',reply({},503)),{state:'uncertain'});
 assert.deepEqual(await sendAdminPush(token,'secret',async()=>{throw Error('timeout')}),{state:'uncertain'});
 assert.deepEqual(await sendAdminPush(token,'secret',reply({data:{status:'ok',id:'bad'}})),{state:'uncertain'});
});
test('receipt status distinguishes provider handoff, unknown and token invalidation',async()=>{
 for(const [receipt,expected] of [[{status:'ok'},'provider_received'],[{status:'error',details:{error:'DeviceNotRegistered'}},'invalid_token'],[{status:'error'},'provider_error'],[undefined,'pending']]) assert.equal(await checkAdminPushReceipt(ticket,'secret',reply({data:{[ticket]:receipt}})),expected);
});
