import assert from 'node:assert/strict';
import {issueRecipient, mayConsumeRecipient} from './fan-group-sender-eligibility-review.mjs';
const normal={active:true,fan:true,normal:true,publicProfile:true,deleting:false};
const sender={signed:true,exactScope:true,owner:true,author:normal,heldOrRemoved:false,
  generation:'publication-1',authorKey:'synthetic-a',scope:'women.club.group.post'};
const target={member:normal,sameGroup:true,distinctFromAuthor:true,blockedEitherDirection:false,
  optedIn:true,optInEpoch:'approval-1',key:'synthetic-b',handle:'prohooper'};
const now=12345, token='N'.repeat(43);
const issue=(s=sender,t=target,h='prohooper')=>issueRecipient(s,t,h,now,()=>token);
assert.deepEqual(issue().response,{label:'prohooper',capability:token,expiresAt:now+120000});
for(const s of [{owner:false},{signed:false},{exactScope:false},{heldOrRemoved:true},{author:{...normal,normal:false}}])
  assert.equal(issue({...sender,...s}),null);
for(const t of [{optedIn:false},{sameGroup:false},{blockedEitherDirection:true},{distinctFromAuthor:false},
    {member:{...normal,deleting:true}},{member:{...normal,publicProfile:false}}])
  assert.equal(issue(sender,{...target,...t}),null);
assert.equal(issue(sender,target,'pro'),null);
assert.equal(issue(sender,target,'prohooper*'),null);
const bound={...issue().binding,used:false};
assert.equal(mayConsumeRecipient(sender,target,bound,now+1000),true);
for(const s of [{scope:'men.club.group.post'},{scope:'women.club.group.other-post'},{generation:'publication-2'},
    {authorKey:'synthetic-c'},{heldOrRemoved:true}])
  assert.equal(mayConsumeRecipient({...sender,...s},target,bound,now+1000),false);
for(const t of [{blockedEitherDirection:true},{optedIn:false},{optInEpoch:'approval-after-opt-out'},
    {sameGroup:false},{member:{...normal,normal:false}},{key:'synthetic-c'}])
  assert.equal(mayConsumeRecipient(sender,{...target,...t},bound,now+1000),false);
assert.equal(mayConsumeRecipient(sender,target,{...bound,action:'other'},now+1000),false);
assert.equal(mayConsumeRecipient(sender,target,bound,bound.expiresAt),false);
assert.equal(mayConsumeRecipient(sender,target,{...bound,used:true},now+1000),false);
console.log('PASS Fan Group exact sender/recipient reference contract');
