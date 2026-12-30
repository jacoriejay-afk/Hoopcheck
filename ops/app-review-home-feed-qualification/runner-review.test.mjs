// Disconnected orchestration checks only. Fake tokens and receipts here never
// constitute signature, provider, protected-workflow or database evidence.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {runHomeFeedReviewQualification} from './runner-review.mjs';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hash=s=>createHash('sha256').update(s).digest('hex');
const now=()=>Date.parse('2026-12-30T20:00:00Z');
const origin='https://oibsppyngtbfaitlxlvl.supabase.co';
const token=c=>'e30.'+Buffer.from(JSON.stringify(c)).toString('base64url')+'.mock';
const actor=(n,s)=>({owner:id(n),session:id(s),accessToken:token({sub:id(n),session_id:id(s),iss:origin+'/auth/v1',aud:'authenticated',role:'authenticated',is_anonymous:false,aal:'aal1',exp:now()/1000+300})});
function setup({preHeld=false,negativeLeak=false,armLost=false,restoreLost=false}={}){
  const calls=[];
  const manifest={owner:id(1),observer:id(2),peer:id(2),club:id(3),review:id(4),post:id(5),postBodySha256:hash('approved synthetic body'),provenanceSha256:hash('reviewed provenance'),restorationSha256:hash('reviewed restore scope')};
  const reply=(i,state,o)=>({...i,state,...o});
  const adapter={
    async preflight(i){calls.push('preflight');return reply(i,'preflight',{ownerReviewVerified:true,exclusiveWriterWindow:true,registryDarkAndEmpty:true,exactCatalogVerified:true,syntheticProvenanceVerified:true,ownerHasVerifiedSandboxMembership:!preHeld,reviewerLiveNonStaffMfa:true,observerLiveNonStaffMfa:true,restorePlanSha256:manifest.restorationSha256,restorationIndependentlyReviewed:true});},
    async reserve(i){calls.push('reserve');return reply(i,'reserved',{oneUseBurned:true,durableRecovery:true});},
    async arm(i){calls.push('arm');if(armLost)throw Error('lost');return reply(i,'armed',{scopeSha256:hash('scope'),exactReviewedSql:true,exactSignedLeaseBound:true,onlyApprovedResources:true,expiryFenceVerified:true,restorePlanSha256:manifest.restorationSha256});},
    async restoreOrReconcile(i){calls.push('restore');if(restoreLost)throw Error('lost');return reply(i,'restored',{durablePermitSealed:true,allTemporaryPermissionsRemoved:true,reviewerAccessDisabled:true,terminalHistoryPreserved:true,otherAccountsUnchanged:true,restorationSha256:manifest.restorationSha256});},
    async inspectRestoration(i){calls.push('inspect');return reply(i,'restored',{catalogVerified:true,noActiveReviewLeases:true,noActiveWriter:true,terminalHistoryPreserved:true,restorationSha256:manifest.restorationSha256});}
  };
  const actors={reviewer:actor(1,6),observer:actor(2,7)};
  const anonKey=token({role:'anon',ref:'oibsppyngtbfaitlxlvl'});
  const fetchImpl=async (u,options)=>{
    assert.equal(u.origin,origin);assert.equal(options.redirect,'error');
    const bearer=options.headers.Authorization.slice(7);
    if(u.pathname.endsWith('/user'))return Response.json({id:bearer===actors.reviewer.accessToken?id(1):id(2),role:'authenticated',is_anonymous:false,email_confirmed_at:'yes'});
    if(u.pathname.endsWith('app_review_home_text_feed_read')&&(bearer===actors.reviewer.accessToken||negativeLeak))
      return Response.json({club:{id:id(3)},post:{id:id(5),author_id:id(2),body:'approved synthetic body'}});
    return Response.json({code:'42501'},{status:403});
  };
  const args={env:{GITHUB_REPOSITORY:'jacoriejay-afk/Hoopcheck',GITHUB_REPOSITORY_ID:'1398296057',GITHUB_ACTOR_ID:'336123767',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',GITHUB_RUN_ATTEMPT:'1',HC_APP_REVIEW_PROJECT_REF:'oibsppyngtbfaitlxlvl',HC_APP_REVIEW_QUALIFICATION_ENABLED:'true',HC_APP_REVIEW_ENVIRONMENT:'hoopcheck-app-review-isolated',HC_APP_REVIEW_ENVIRONMENT_ID:'32702899597',GITHUB_SHA:'a'.repeat(40),GITHUB_RUN_ID:'123'},permit:id(8),expiresAt:new Date(now()+120000).toISOString(),manifest,anonKey,actors,adapter,fetchImpl,now};
  return {args,calls};
}
for(const [name,options,want,expected] of [
  ['qualified signed read plus restoration',{},'signed_home_feed_pass_restored',['preflight','reserve','arm','restore','inspect']],
  ['wrong Sandbox owner blocks before reservation',{preHeld:true},'held_no_qualification',['preflight']],
  ['foreign read leak never passes and restores',{negativeLeak:true},'held_no_qualification',['preflight','reserve','arm','restore','inspect']],
  ['ambiguous install reconciled without retry',{armLost:true},'held_no_qualification',['preflight','reserve','arm','restore','inspect']],
  ['missing restoration never passes',{restoreLost:true},'held_recovery_required',['preflight','reserve','arm','restore']],
]){
  test(name,async()=>{const {args,calls}=setup(options);assert.equal((await runHomeFeedReviewQualification(args)).state,want);assert.deepEqual(calls,expected);});
}
test('production or automatic run denied before adapter',async()=>{
  const {args,calls}=setup();args.env.HC_APP_REVIEW_PROJECT_REF='ucbdceaieyenljcwlhnj';
  assert.equal((await runHomeFeedReviewQualification(args)).state,'held_admission');assert.deepEqual(calls,[]);
});
