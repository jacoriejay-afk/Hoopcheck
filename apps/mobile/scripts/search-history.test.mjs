import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSearchHistory,normalizeRecentSearches} from '../src/native/searchHistory.ts';
function fixture(){
 const data=new Map();const storage={async getItem(k){return data.get(k)??null;},async setItem(k,v){data.set(k,v);},async removeItem(k){data.delete(k);},async multiRemove(keys){keys.forEach(k=>data.delete(k));}};
 return {data,storage,history:createSearchHistory(storage)};
}
test('history is account scoped; legacy unscoped searches are erased, never copied',async()=>{
 const {data,history}=fixture();for(const name of ['all-directories','teams','womens-teams','leagues','womens-leagues','players','coaches'])data.set('hoopcheck:recents:'+name,'["private legacy"]');
 await history.remember('a','Paris');await history.remember('b','Baku');
 assert.deepEqual(await history.load('a'),['Paris']);assert.deepEqual(await history.load('b'),['Baku']);
 for(const name of ['all-directories','teams','womens-teams','leagues','womens-leagues','players','coaches'])assert.equal(data.has('hoopcheck:recents:'+name),false);
});
test('individual and clear-all deletion persist, and notify all subscribed directories',async()=>{
 const {data,history,storage}=fixture();let observed=[];
 const stop=history.subscribe('a',items=>{observed=items;});
 await history.remember('a','Paris');await history.remember('a','Baku');await history.remember('b','Rome');
 await history.remove('a','Paris');assert.deepEqual(observed,['Baku']);
 await history.clear('a');assert.deepEqual(observed,[]);assert.equal(data.has('hoopcheck:recents:v2:a'),false);
 stop();const reopened=createSearchHistory(storage);assert.deepEqual(await reopened.load('a'),[]);assert.deepEqual(await reopened.load('b'),['Rome']);
});
test('queued writes cannot resurrect cleared history',async()=>{
 const {history}=fixture();await Promise.all([history.remember('a','Paris'),history.remember('a','Baku'),history.clear('a')]);
 assert.deepEqual(await history.load('a'),[]);
});
test('failed deletion does not publish a false success',async()=>{
 const {storage,history}=fixture();await history.remember('a','Paris');let observed=null;history.subscribe('a',items=>{observed=items;});
 storage.removeItem=async()=>{throw Error('storage unavailable');};await assert.rejects(history.clear('a'));assert.equal(observed,null);assert.deepEqual(await history.load('a'),['Paris']);
});
test('history is bounded, cleaned and case-insensitively deduplicated',()=>{
 assert.deepEqual(normalizeRecentSearches([' Paris ','paris',null,'x','Baku','Rome','London','Tokyo','Oslo']),['Paris','Baku','Rome','London','Tokyo']);
});
