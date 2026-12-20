import { test } from "node:test";
import assert from "node:assert/strict";
import {
 PROFILE_STORY_HIGHLIGHT_POLICY as policy, parseProfileStoryHighlightIntent as parse,
 canStageProfileStoryHighlight as canStage, canReadProfileStoryHighlight as canRead,
} from "../lib/hoopfeed/profile-story-highlight-policy.mjs";
const ownerId="00000000-0000-4000-8000-000000000011", storyId="00000000-0000-4000-8000-000000000012",
 requestId="00000000-0000-4000-8000-000000000013", viewerId="00000000-0000-4000-8000-000000000014";
const intent={storyId,requestId,acknowledgement:policy};
const owner={id:ownerId,eligible:true,activeSession:true,mfaSatisfied:true,canWriteFeed:true,player:true,profileVisible:true,activeForPublishing:true};
const viewer={id:viewerId,eligible:true,activeSession:true,mfaSatisfied:true,canReadFeed:true,blockedEitherWay:false,canSeeProfile:true};
const story={id:storyId,ownerId,kind:"story",mediaKind:"photo",audience:"community",moderation:"approved",revoked:false,shared:false,ownedPrivatePhoto:true,expiresAt:1000};
const saved={id:requestId,sourceStoryId:storyId,ownerId,visibility:"eligible_profile_viewers",revoked:false,policy,mediaKind:"photo",moderation:"approved",independentPrivateAsset:true,sourceAudience:"community",sourceDisposition:"expired_normally",copiedAt:900,sourceExpiresAt:1000};
test("only explicit consent for an exact Story and operation; no injected storage or owner fields",()=>{
 assert.deepEqual(parse(intent),intent);
 for(const input of [null,[],{...intent,ownerId},{...intent,storagePath:"untrusted"},{...intent,acknowledgement:true},{...intent,requestId:"bad"}])assert.equal(parse(input),null);
});
test("candidate starts only with active session and owned, approved, still-live community photo",()=>{
 assert.equal(canStage(intent,owner,story,999),true);
 assert.equal(canStage(intent,owner,story,1000),false);
 for(const value of [{ownerId:viewerId},{id:requestId},{kind:"discussion"},{mediaKind:"video"},{audience:"followers"},{moderation:"pending"},{revoked:true},{shared:true},{ownedPrivatePhoto:undefined}])assert.equal(canStage(intent,owner,{...story,...value},999),false);
 for(const value of [{activeSession:false},{eligible:false},{mfaSatisfied:false},{canWriteFeed:false},{player:false},{profileVisible:false},{activeForPublishing:false}])assert.equal(canStage(intent,{...owner,...value},story,999),false);
});
test("after normal Story expiry a separately opted-in independently moderated photo still requires current profile and feed access",()=>{
 assert.equal(canRead(saved,owner,viewer,1100),true);
 for(const value of [{activeSession:false},{eligible:false},{mfaSatisfied:false},{canReadFeed:false},{blockedEitherWay:true},{blockedEitherWay:undefined},{canSeeProfile:false}])assert.equal(canRead(saved,owner,{...viewer,...value},1100),false);
 for(const value of [{id:viewerId},{eligible:false},{activeForPublishing:false},{profileVisible:false}])assert.equal(canRead(saved,{...owner,...value},viewer,1100),false);
});
test("fail closed for removed/unknown originals, revoked Highlights, or a reused source Story asset",()=>{
 for(const value of [{sourceDisposition:"removed"},{sourceDisposition:"unknown"},{independentPrivateAsset:false},{revoked:true},{sourceAudience:"followers"},{visibility:"public"},{policy:null},{moderation:"pending"},{mediaKind:"video"},{copiedAt:1000},{copiedAt:1200}])assert.equal(canRead({...saved,...value},owner,viewer,1100),false);
});

test("lifecycle disposition agrees with the exact expiry boundary",()=>{
 const active={...saved,sourceDisposition:"active"};
 assert.equal(canRead(active,owner,viewer,999),true);
 assert.equal(canRead(saved,owner,viewer,999),false);
 assert.equal(canRead(active,owner,viewer,1000),false);
 assert.equal(canRead(saved,owner,viewer,1000),true);
 assert.equal(canRead({...saved,sourceDisposition:"removed"},owner,viewer,1000),false);
});
