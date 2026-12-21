import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {virtualCommentRows} from '../src/native/virtualCommentRows.ts';
const authorId="synthetic";
test('500 expanded replies are individual lazy cells, not a mounted subtree',()=>{
 const section={root:{id:"root",authorId},replies:Array.from({length:500},(_,i)=>({id:"r"+i,authorId})),focused:false};
 let rendered=0;
 const rows=virtualCommentRows([section],()=>({key:"root",expanded:true}),x=>{rendered++;return x.id;},()=>{rendered++;return "collapse";});
 assert.equal(rows.length,502);assert.equal(rendered,0);assert.equal(new Set(rows.map(r=>r.id)).size,502);
 assert.deepEqual(rows.slice(0,4).map(r=>r.render()),["root","collapse","r0","r1"]);
 assert.equal(rendered,4);assert.equal(rows.at(-1).id,"comment:r499");
});
test('collapse and neighboring threads retain stable root IDs and do not render hidden replies',()=>{
 const sections=[{root:{id:"one"},replies:[{id:"reply"}],focused:false},{root:{id:"two"},replies:[],focused:false}];
 const make=expanded=>virtualCommentRows(sections,s=>({key:s.root.id,expanded}),x=>x.id,()=>null).map(x=>x.id);
 assert.deepEqual(make(false),["comment:one","toggle:one","comment:two"]);
 assert.deepEqual(make(true),["comment:one","toggle:one","comment:reply","comment:two"]);
});
test('virtual cells do not replace the bottom composer or existing exact-link branch',()=>{
 const file=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const feed=file('../app/feed.tsx'),sheet=file('../components/Sheet.tsx'),web=file('../components/CommentSheet.tsx');
 assert.match(feed,/Boolean\(post&&\!\(sharedComment&&linkedId===post.id\)\)/);
 assert.match(feed,/readerCurrent\(\).*autoCommentPages/);
 assert.match(feed,/threadList=\{useVirtualCommentList&&post\?\{key:JSON.stringify\(\[scope,post.id\]\)/);
 assert.match(feed,/footer=\{commentComposer\}/);
 assert.match(sheet,/BottomSheetFlatList<SheetThreadRow>/);
 assert.match(sheet,/\{footer!=null\?<View/);
 assert.match(web,/<FlatList<SheetThreadRow>/);
 assert.match(web,/\{thread&&footer!=null\?<View/);
});
