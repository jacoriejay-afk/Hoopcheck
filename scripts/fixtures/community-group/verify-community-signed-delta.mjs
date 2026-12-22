import assert from "node:assert/strict";
// Invoke only from a sealed disposable stack after exact group's catalogs,
// test database identity/empty baseline, and actual GoTrue identities are attested.
// Owner/member accepted contact, outsider distinct; producer is existing approved post route/fixture.
export async function verifyCommunityGroupSignedDelta(f, {group,channel,post}) {
 assert.equal(f.sealed,true);
 assert.equal(f.apiOrigin,"http://127.0.0.1:54321");
 const {owner,member,outsider}=f.subjects;
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
 assert.ok([group,channel,post,owner.id,member.id,outsider.id,owner.sessionId,member.sessionId,outsider.sessionId].every(x=>uuid.test(x)));
 assert.equal(new Set([owner.id,member.id,outsider.id]).size,3);
 assert.equal(new Set([owner.sessionId,member.sessionId,outsider.sessionId]).size,3);
 const action=async(who,p_action,args={})=>{
   const r=await f.rpc(who,"hoop_group_access_action",{p_action,...args});
   assert.equal(r.status,200);assert.equal(r.data?.ok,true);return r.data.id;
 };
 const select=async(who,table,id,expected)=>{
   const r=await f.selectExact(who,table,id);
   assert.equal(r.status,200);assert.deepEqual(r.data.map(x=>x.id),expected?[id]:[]);
 };
 const space="hoop_group_spaces",channels="hoop_group_channels",posts="hoop_group_posts";
 const target={p_space:group,p_target:member.id}, grant={...target,p_channel:channel};
 assert.equal(await action(owner,"create_private_group",{p_target:group,p_name:"Pro Hooper"}),group);
 assert.equal(await action(owner,"create_private_channel",{p_space:group,p_target:channel,p_name:"Club Insider"}),channel);
 const invitation=await action(owner,"invite",target);
 assert.match(invitation,uuid);
 await select(member,space,group,false);
 await select(outsider,space,group,false);
 await action(member,"accept_invite",{p_target:invitation});
 await select(member,space,group,true);
 await select(member,channels,channel,false);
 await action(owner,"grant_channel",grant);
 await select(member,channels,channel,true);
 await f.produceApprovedFixturePost({owner,channel,id:post,body:"Club Insider"});
 await select(member,posts,post,true);
 await select(outsider,posts,post,false);
 await f.setBlock(member.id,owner.id,true);
 await select(member,posts,post,false);
 await f.setBlock(member.id,owner.id,false);
 await select(member,posts,post,true);
 await action(owner,"revoke_channel",grant);
 await select(member,posts,post,false);
 await action(owner,"ban_member",target);
 await select(member,space,group,false);
 await f.revokeSession(owner);
 await select(owner,posts,post,false);
}
