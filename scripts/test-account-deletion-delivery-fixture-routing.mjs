import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {handleCompletionDelivered,completionSender,completionSubject,completionTag} from '../lib/server/account-deletion-resend-delivery.mjs';

const now=Date.parse('2026-12-30T12:00:00.000Z');
const recipient='delivered+31bd2e8a-1417-4289-99f2-6273b42d5ffc@resend.dev';
const webhookKey=Buffer.alloc(24,19);
const fixtureKey=Buffer.alloc(32,27).toString('base64');
const productionRef='ucbdceaieyenljcwlhnj';
const regular={
 HOOPCHECK_D5_SIGNED_DELIVERY_WEBHOOK_ENABLED:'true',
 ACCOUNT_DELETION_EXPECTED_PROJECT_REF:productionRef,
 NEXT_PUBLIC_SUPABASE_URL:'https://'+productionRef+'.supabase.co',
 ACCOUNT_DELETION_APPROVED_POLICY_VERSION:'hoopcheck-deletion-v1-owner-approved',
 ACCOUNT_DELETION_RESEND_WEBHOOK_SECRET:'whsec_'+webhookKey.toString('base64'),
 ACCOUNT_DELETION_RESEND_ATTESTATION_KEY:Buffer.alloc(32,15).toString('base64'),
 SUPABASE_SERVICE_ROLE_KEY:'production-service',
};
const armed={
 ...regular,
 HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ENABLED:'true',
 HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ATTESTATION_KEY:fixtureKey,
 HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_RECIPIENT:recipient,
 HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_EXPIRES_AT:new Date(now+30000).toISOString(),
};

function request(to=recipient,id='msg_fixture0123456789'){
 const raw=JSON.stringify({type:'email.delivered',created_at:new Date(now).toISOString(),data:{
  email_id:'44444444-4444-4444-8444-444444444444',from:completionSender,subject:completionSubject,
  to:[to],created_at:new Date(now-1000).toISOString(),tags:{[completionTag]:'11111111-1111-4111-8111-111111111111'},
 }});
 const ts=String(now/1000);
 const sig=createHmac('sha256',webhookKey).update(id+'.'+ts+'.'+raw).digest('base64');
 return new Request('https://hoopcheck.online/api/webhooks/account-deletion-resend',{
  method:'POST',body:raw,headers:{'Content-Type':'application/json','svix-id':id,'svix-timestamp':ts,'svix-signature':'v1,'+sig},
 });
}

test('one authentic fixture sends only signed minimized Test claims',async()=>{
 const record=()=>assert.fail('fixture must never fall through to production');
 let forwards=0;
 const send=async(url,init)=>{
  forwards++;
  assert.equal(url,'https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/deletion-delivery-fixture');
  assert.equal(init.redirect,'error');
  assert.deepEqual(init.headers,{'Content-Type':'application/json'});
  const args=JSON.parse(init.body);
  assert.equal(args.p_project_ref,'oibsppyngtbfaitlxlvl');
  assert.equal(args.p_recipient_sha256,createHash('sha256').update(recipient).digest('hex'));
  for(const privateValue of [recipient,completionSubject,'production-service','msg_fixture0123456789']){
   assert.ok(!init.body.includes(privateValue));
  }
  return new Response(null,{status:204});
 };
 assert.equal((await handleCompletionDelivered(request(),armed,record,now,send)).status,204);
 const forged=request();
 forged.headers.set('svix-id','msg_forged0123456789');
 assert.equal((await handleCompletionDelivered(forged,armed,record,now,send)).status,401);
 assert.equal(forwards,1);
});

test('ordinary events and disabled fixture routing retain the production recorder',async()=>{
 let calls=0;
 const record=async(url,key,args)=>{
  calls++;
  assert.equal(url,regular.NEXT_PUBLIC_SUPABASE_URL);
  assert.equal(key,'production-service');
  assert.equal(args.p_project_ref,productionRef);
  return 'recorded';
 };
 const send=()=>assert.fail('must never send unrelated events to Test');
 assert.equal((await handleCompletionDelivered(request('member@example.com'),armed,record,now,send)).status,204);
 assert.equal((await handleCompletionDelivered(request('delivered+aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa@resend.dev'),armed,record,now,send)).status,204);
 assert.equal((await handleCompletionDelivered(request(),regular,record,now,send)).status,204);
 assert.equal(calls,3);
});

test('fixture expiry, key reuse and failed handoff cannot fall through to production',async()=>{
 const record=()=>assert.fail('must not record a failed fixture in production');
 const send=()=>assert.fail('invalid scope must not reach Test');
 assert.equal((await handleCompletionDelivered(request(),armed,record,now+31000,send)).status,503);
 assert.equal((await handleCompletionDelivered(request(),{
  ...armed,HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ATTESTATION_KEY:regular.ACCOUNT_DELETION_RESEND_ATTESTATION_KEY,
 },record,now,send)).status,503);
 assert.equal((await handleCompletionDelivered(request(),armed,record,now,async()=>new Response(null,{status:401}))).status,503);
});
