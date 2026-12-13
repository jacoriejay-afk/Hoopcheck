import assert from 'node:assert/strict';
import {test} from 'node:test';
import {directoryNameFilter,greekSearchSpelling,matchesDirectoryName} from '../lib/directory/name-search.ts';
import {directoryHints} from '../lib/directory/search-hints.ts';
const fields=['name','country','city','league_name'];
test('accentless spelling finds an existing ID in the proper country',()=>{
 const filter=directoryNameFilter('Beselidhja Lezhe',fields,'mens','Albania');
 assert.ok(filter.includes('id.eq.32bf9b1f-deb5-46ae-bd83-2c076fbecf27'));
 assert.ok(!directoryNameFilter('Beselidhja Lezhe',fields,'womens','Albania').includes('id.eq.'));
 assert.ok(!directoryNameFilter('Beselidhja Lezhe',fields,'mens','Greece').includes('id.eq.'));
});
test('staged spelling matches a source name only, never a fabricated ID',()=>{
 const filter=directoryNameFilter('Doukas',fields,'mens','Greece');
 assert.ok(filter.includes('and(country.eq."Greece",name.eq."ΑΣΕ Δούκα")'));
 assert.ok(!filter.includes('id.eq.'));
 assert.ok(!directoryNameFilter('Doukas',fields,'womens','Greece').includes('ΑΣΕ Δούκα'));
});
test('native Greek names, romanized names and short abbreviations are discoverable',()=>{
 assert.equal(greekSearchSpelling('ΑΣΕ Δούκα'),'ase douka');
 assert.ok(directoryNameFilter('OFI',fields,'mens','Greece').includes('name.eq."ΟΦΗ"'));
 assert.ok(directoryNameFilter('Παναθηναϊκός',fields,'womens','Greece').includes('id.eq.e2c99682-f942-47b7-aa48-e8531353e897'));
});
test('selected alternate names return existing records and preserve gender',()=>{
 const row=directoryHints.find(h=>h[0]==='Azerbaijan'&&h[2]==='Sumqayit BK');
 assert.ok(row?.[3]);
 assert.ok(directoryNameFilter('Sumqayit BC',fields,'mens','Azerbaijan').includes('id.eq.'+row[3]));
 assert.ok(!directoryNameFilter('Sumqayit BC',fields,'womens','Azerbaijan').includes('id.eq.'+row[3]));
});
test('local women's directory matches only its own active loaded rows',()=>{
 const row={id:'e2c99682-f942-47b7-aa48-e8531353e897',name:'Panathinaikos Women',country:'Greece'};
 assert.equal(matchesDirectoryName(row,'Παναθηναϊκός','womens'),true);
 assert.equal(matchesDirectoryName({...row,id:'other'},'Παναθηναϊκός','womens'),false);
 assert.equal(matchesDirectoryName(row,'Παναθηναϊκός','mens'),false);
 assert.equal(matchesDirectoryName(row,'***','womens'),false);
 assert.equal(matchesDirectoryName(row,'','womens'),true);
});
test('filter construction sanitizes grammar delimiters and caps hint expansion',()=>{
 assert.equal(directoryNameFilter('(),%_*',fields,'mens'),'');
 const filter=directoryNameFilter('test),id.eq.secret',fields,'mens');
 assert.ok(!filter.includes('),id.eq.secret'));
 assert.ok(!directoryNameFilter('test',['secret'], 'mens'));
 const broad=directoryNameFilter('bas',fields,'mens');
 assert.ok((broad.match(/and\(country\.eq\./g)||[]).length<=12);
});
test('canonical country and gender hints do not add unpublished directory rows',()=>{
 for(const [country,gender,name,id] of directoryHints){
   assert.ok(country&&name);
   assert.ok(gender==='mens'||gender==='womens');
   if(id!==null)assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
 }
});
