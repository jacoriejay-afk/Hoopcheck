import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {nextCommentPageOnScroll as next} from '../src/native/commentThreads.ts';
const page={offset:0,loading:false,error:"",more:true};
const near={y:810,height:1200,viewport:350};
test('near bottom returns the next existing 50-row page only for an intentional scroll',()=>{
 assert.equal(next(page,near),50);
 assert.equal(next({...page,offset:100},near),150);
 for(const x of [{y:0},{y:20},{y:-1},{height:300},{viewport:0},{height:Infinity},{y:NaN}])
  assert.equal(next(page,{...near,...x}),null);
});
test('complete, pending, and failed pages never auto-load and malformed offsets are held',()=>{
 for(const p of [undefined,{...page,more:false},{...page,loading:true},{...page,error:"retry"}, {...page,offset:-50},{...page,offset:0.5},{...page,offset:Number.MAX_SAFE_INTEGER}])
  assert.equal(next(p,near),null);
});
test('comment-only scroll passthrough retains the live access check, per-page latch and explicit fallback',()=>{
 const get=file=>readFileSync(new URL(file,import.meta.url),'utf8');
 const sheet=get('../components/CommentSheet.tsx'),base=get('../components/Sheet.tsx'),feed=get('../app/feed.tsx');
 assert.match(sheet,/onThreadScroll=\{thread\?onThreadScroll:undefined\}/);
 assert.match(base, /<BottomSheetScrollView[^>]+onScroll=\{onThreadScroll\}/);
 assert.match(feed,/if\(!readerCurrent\(\)\|\|autoCommentPages\.current\.has\(page\)\|\|commentRequests\.current\.has\(post.id\)\)return/);
 assert.match(feed,/autoCommentPages\.current\.add\(page\);void loadComments\(post.id,next\)/);
 assert.match(feed,/Load more comments/);
});
