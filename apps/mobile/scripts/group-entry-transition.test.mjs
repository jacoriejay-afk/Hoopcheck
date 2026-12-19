import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";

const groups=readFileSync(new URL("../components/HoopGroupsChannels.tsx",import.meta.url),"utf8");
const chat=readFileSync(new URL("../app/messages.tsx",import.meta.url),"utf8");
const start=groups.indexOf("    async function load() {");
const code=ts.transpileModule(groups.slice(start,groups.indexOf("    void load();",start)),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
for(const switched of [false,true]) test("linked discussion starts while directory is pending; owner fence " +(switched?"rejects":"admits"),async()=>{
 const calls=[],published=[];
 const owner={},space={id:"group",slug:"players"},channel={id:"welcome",space_id:space.id};
 let release;
 const directory=new Promise(resolve=>{release=resolve;});
 const env={alive:true,controller:new AbortController(),deadline:undefined,
  safetyToken:async()=>{calls.push("verify");return switched&&calls.filter(x=>x==="verify").length>1?"replaced":"verified";},
  supabase:{},userId:owner,directoryEnabled:true,groupAlertsEnabled:false,fromChat:true,commentActionsEnabled:false,commentHint:null,commentParent:null,discussionHint:channel.id,inviteSlug:null,
  directoryInput:{current:{query:"",mode:"all",stack:[null],slug:null}},ignoredDirectoryLink:{current:{invite:null,discussion:null}},
  readGroupDirectoryPage:async()=>{calls.push("directory");return directory;},resolveGroupChannelLink:async()=>{calls.push("exact");return {space,channel};},
  setSpaces:items=>published.push(...items),setPostSnapshot(){},setDirectoryNext(){},setChannels(){},setJoined(){},setSpaceId(){},setChannelId(){},setQuery(){},setFilter(){},setUnconfirmedJoin(){},setDirectoryPage(){},setDirectoryApplied(){},setError(){},setLoading(){}};
 const task=new Function(...Object.keys(env),code+"\nreturn load()")(...Object.values(env));
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,["verify","directory","exact"]);assert.deepEqual(published,[]);
 release({spaces:[],channels:[],joined:[],next:null});await task;
 assert.deepEqual(calls,["verify","directory","exact","verify"]);
 assert.deepEqual(published,switched?[]:[space]);
});
test("returning from a discussion cannot show the empty inbox before a fresh read",()=>{
 assert.match(chat,/const inboxPending = loading \|\| \(!userId && !offline && !error\)/);
 assert.match(chat,/inboxPending&&!visibleThreads.length\?<ContentLoadingPlaceholder/);
 assert.match(chat,/!opened&&effectiveFilter!=="groups"&&!inboxPending&&!offline&&!error&&!matchingThreads.length/);
 assert.match(chat,/generation.current\+\+;inboxLoading.current=false;[\s\S]*?setRequests\(\[\]\); setMessages\(\[\]\);/);
});
