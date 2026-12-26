import { ordinaryRawEffects } from "./review-raw-effects-fixture.mjs";
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Execute the real component callback in a controlled auth fixture without native modules.
const source=readFileSync(new URL('../components/PlayerPassport.tsx',import.meta.url),'utf8');
const action=source.slice(source.indexOf('  async function share()'),source.indexOf('\n  return <>'));
const declaration=action.match(/let exportToken: string \| undefined;/)?.[0]??'';
const callback=action.slice(action.indexOf('identity: async () => {')+'identity: '.length,action.indexOf('\n        available:')).trim().replace(/,$/,'');
const js=ts.transpileModule(`${declaration}\nreturn (${callback});`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const create=new Function('owner','supabase','readWithDeadline','requestNativeAccount','process','current','generation','focused','mounted','AppState','guardNativeRawHttp',js);
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const session=(id=owner,token='token-a')=>({data:{session:{user:{id},access_token:token}},error:null});
const identity={id:owner,accountType:'player'};
function fixture({sessions=[],verified=identity,afterVerify}={}){
 let i=0;const tokens=[];const scope={generation:{current:0},focused:{current:true},mounted:{current:true},app:{currentState:'active'}};
 const run=create(owner,{auth:{getSession:async()=>sessions[i++]??session()}},fn=>fn(),async(url,token)=>{tokens.push(token);afterVerify?.(scope);return {user:verified};},{env:{}},0,scope.generation,scope.focused,scope.mounted,scope.app,ordinaryRawEffects.guardNativeRawHttp);
 return {run,tokens,scope};
}
test('both verifications succeed with unchanged exact token',async()=>{const f=fixture();assert.deepEqual(await f.run(),identity);assert.deepEqual(await f.run(),identity);assert.deepEqual(f.tokens,['token-a','token-a']);});
test('same-owner token replacement between verifications requires a fresh export',async()=>{const f=fixture({sessions:[session(),session(),session(owner,'token-b'),session(owner,'token-b')]});assert.deepEqual(await f.run(),identity);assert.equal(await f.run(),null);assert.deepEqual(f.tokens,['token-a']);});
test('same-owner token replacement during server verification is denied',async()=>{const f=fixture({sessions:[session(),session(owner,'token-b')]});assert.equal(await f.run(),null);});
test('account switch during server verification is denied',async()=>{const f=fixture({sessions:[session(),session(other)]});assert.equal(await f.run(),null);});
test('sign-out during server verification is denied',async()=>{const f=fixture({sessions:[session(),{data:{session:null},error:null}]});assert.equal(await f.run(),null);});
test('session lookup error after verification fails closed',async()=>{const f=fixture({sessions:[session(),{...session(),error:Error('offline')}]});assert.equal(await f.run(),null);});
test('missing bearer never reaches the server',async()=>{const f=fixture({sessions:[session(owner,'')]});assert.equal(await f.run(),null);assert.deepEqual(f.tokens,[]);});
test('server identity or role mismatch is denied',async()=>{for(const verified of [{id:other,accountType:'player'},{id:owner,accountType:'fan'}])assert.equal(await fixture({verified}).run(),null);});
test('foreign initial session is denied before any server request',async()=>{const f=fixture({sessions:[session(other)]});assert.equal(await f.run(),null);assert.deepEqual(f.tokens,[]);});
