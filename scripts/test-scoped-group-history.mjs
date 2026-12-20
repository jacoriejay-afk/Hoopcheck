import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
// Hosted web CI runs Node 20. Execute the same shared session policy as the
// application, rather than requiring Node to import its TypeScript directly.
const asModule = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const sessionSource = readFileSync(new URL("../lib/auth/mfa-core.ts", import.meta.url), "utf8");
const sessionModule = asModule(ts.transpileModule(sessionSource, {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const historySource = readFileSync(new URL("../lib/team-hq/scoped-group-history.mjs", import.meta.url), "utf8");
assert.ok(historySource.includes('"../auth/mfa-core.ts"'));
const historyFile = new URL("../lib/team-hq/scoped-group-history.mjs", import.meta.url);
const executable = historySource.replace('"../auth/mfa-core.ts"', JSON.stringify(sessionModule))
  .replace(/from "(\.\/[^"]+\.mjs)"/g, (_, specifier) => "from " + JSON.stringify(new URL(specifier, historyFile).href));
const {requestScopedHistory} = await import(asModule(executable));
const userId="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",clubId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",groupId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",postId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const scope={directory:"women",clubId},membership={...scope,groupId,userId,member:true},base={...scope,groupId,userId},row={id:postId,authorId:other,body:"Fixture text",createdAt:"2026-12-10T12:00:00.123456+00:00"};
const response={...base,posts:[row]};
const run=(changes={})=>requestScopedHistory({enabled:true,scope,userId,membership,kind:"posts",getSession:async()=>({userId,token:"fixture"}),rpc:async()=>({data:response,error:null}),...changes});
test("posts retain original microsecond cursor and exact directory/group RPC parameters",async()=>{
 const p=await run({limit:1,rpc:async(name,args,token)=>{assert.equal(name,"fan_group_scoped_history_posts");assert.equal(token,"fixture");assert.deepEqual(args,{p_directory:"women",p_club:clubId,p_group:groupId,p_limit:1,p_before_at:null,p_before_id:null});return {data:response,error:null};}});
 assert.deepEqual(p,{rows:[row],nextCursor:{createdAt:row.createdAt,id:row.id}});
 assert.deepEqual(await run({cursor:p.nextCursor,rpc:async(name,args)=>{assert.equal(args.p_before_at,row.createdAt);assert.equal(args.p_before_id,row.id);return {data:{...base,posts:[]},error:null};}}),{rows:[],nextCursor:null});
});
test("comments bind the parent post, use forward cursor, never use legacy route",async()=>{
 const cursor={createdAt:row.createdAt,id:other};
 await run({kind:"comments",postId,cursor,rpc:async(name,args)=>{assert.equal(name,"fan_group_scoped_history_comments");assert.deepEqual(args,{p_directory:"women",p_club:clubId,p_group:groupId,p_limit:20,p_post:postId,p_after_at:cursor.createdAt,p_after_id:cursor.id});return {data:{...base,postId,comments:[row]},error:null};}});
 await assert.rejects(run({kind:"comments",postId,rpc:async()=>({data:{...base,postId:other,comments:[]},error:null})}));
});
test("disabled, nonmember, wrong scope, invalid limits and cursors never invoke RPC",async()=>{
 let calls=0;
 for(const input of [{enabled:false},{membership:{...membership,member:false}},{membership:{...membership,directory:"men"}},{limit:51},{kind:"comments"},{cursor:{id:other,createdAt:"invalid"}}])await assert.rejects(run({...input,rpc:async()=>{calls++;return {data:response,error:null};}}));
 assert.equal(calls,0);
});
test("reject cross-directory and foreign group receipts, unexpected fields and duplicate rows",async()=>{
 for(const data of [{...response,directory:"men"},{...response,groupId:other},{...response,userId:other},{...response,posts:[{...row,imageUrl:"private"}]},{...response,posts:[row,row]},{...response,posts:[{...row,createdAt:"infinity"}]}])await assert.rejects(run({rpc:async()=>({data,error:null})}));
 await assert.rejects(run({cursor:{createdAt:row.createdAt,id:row.id}}));
});
const fixtureToken=(session_id,exp)=>"header."+Buffer.from(JSON.stringify({session_id,exp})).toString("base64url")+".synthetic";
test("same-session token rotation works; account change, missing token and cancellation fail closed",async()=>{
 let calls=0;assert.deepEqual((await run({getSession:async()=>({userId,token:fixtureToken(groupId,++calls)})})).rows,[row]);
 calls=0;await assert.rejects(run({getSession:async()=>({userId:++calls===1?userId:other,token:"fixture"})}));
 calls=0;await assert.rejects(run({getSession:async()=>({userId,token:++calls===1?"fixture":""})}));
 const c=new AbortController();await assert.rejects(run({signal:c.signal,rpc:async()=>{c.abort();return {data:response,error:null};}}));
});

test("history pages must follow strict PostgreSQL tuple order including microseconds",async()=>{
 const earlier={...row,id:other,createdAt:"2026-12-10T12:00:00.123455Z"};
 const later={...row,id:groupId,createdAt:"2026-12-10T13:00:00.123457+01:00"};
 const posts=rows=>async()=>({data:{...base,posts:rows},error:null});
 assert.deepEqual((await run({rpc:posts([later,row,earlier])})).rows,[later,row,earlier]);
 await assert.rejects(run({rpc:posts([earlier,row])}),/Invalid history page order/);
 await assert.rejects(run({cursor:{createdAt:row.createdAt,id:row.id},rpc:posts([later])}),/Invalid history page order/);
 assert.deepEqual((await run({cursor:{createdAt:row.createdAt,id:row.id},rpc:posts([earlier])})).rows,[earlier]);
 const comments=rows=>async()=>({data:{...base,postId,comments:rows},error:null});
 const args={kind:"comments",postId,cursor:{createdAt:earlier.createdAt,id:earlier.id}};
 assert.deepEqual((await run({...args,rpc:comments([row,later])})).rows,[row,later]);
 await assert.rejects(run({...args,rpc:comments([later,row])}),/Invalid history page order/);
 const tie={...row,id:other,createdAt:"2026-12-10T13:00:00.123456+01:00"};
 assert.deepEqual((await run({rpc:posts([row,tie])})).rows,[row,tie]);
 await assert.rejects(run({rpc:posts([tie,row])}),/Invalid history page order/);
});

test("a private feed receipt never survives same-owner session replacement",async()=>{
 let n=0;
 await assert.rejects(run({getSession:async()=>({userId,token:fixtureToken(++n===1?groupId:other,n)})}),/history not confirmed/);
 assert.equal(n,2);
});
