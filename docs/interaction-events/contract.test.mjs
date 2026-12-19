import assert from 'node:assert/strict';
import {test} from 'node:test';
import {durationBucket,shapeInteractionEvent} from './contract.mjs';

test('reviewed events emit only declared values and fixed version',()=>{
 const event=shapeInteractionEvent('navigation.tab_reselected',{intent:'refresh',tab:'following',surface:'feed'});
 assert.deepEqual(event,{name:'navigation.tab_reselected',version:1,properties:{intent:'refresh',tab:'following',surface:'feed'}});
 assert.ok(Object.isFrozen(event.properties));assert.ok(Object.isFrozen(event));
});
test('free text, identifiers, inherited data, symbols and getters are not collected',()=>{
 const source = [
  {surface:'feed',postId:'private'},{surface:'https://private.example/'},{surface:'message'},
  {surface:'feed',[Symbol.for('hidden')]:'private'},Object.create({surface:'feed'}),
  Object.defineProperty({},'surface',{get(){throw Error('must not read private property');}}),
 ];
 for(const row of source) assert.equal(shapeInteractionEvent('navigation.route_shown',row),null);
 assert.equal(shapeInteractionEvent('unapproved.event',{}),null);
});
test('queued is not confirmed; acceptance thresholds have exact bucket edges',()=>{
 assert.equal(shapeInteractionEvent('feed.publish_result',{outcome:'queued'}),null);
 assert.equal(shapeInteractionEvent('feed.publish_result',{outcome:'confirmed'}).properties.outcome,'confirmed');
 assert.deepEqual([-1,99,100,299,300,599,600,1499,1500,Infinity].map(durationBucket),
  [null,'under_100','100_to_299','100_to_299','300_to_599','300_to_599','600_to_1499','600_to_1499','1500_or_more',null]);
});

test('native timings preserve bounded microseconds for independent percentiles',()=>{
 const row={platform:'ios',theme:'asphalt-light',surface:'home',mode:'cold',milestone:'interactive',elapsed_us:1999999};
 assert.deepEqual(shapeInteractionEvent('startup.milestone_timing',row).properties,row);
 for(const patch of [{elapsed_us:0},{elapsed_us:120000001},{elapsed_us:Infinity},{elapsed_us:1.5},{platform:'web'},{id:'private'},{milestone:'splash'}])assert.equal(shapeInteractionEvent('startup.milestone_timing',{...row,...patch}),null);
});
test('native frame summaries require sound presentation counts',()=>{
 const row={platform:'android',theme:'night-court',surface:'directory',expected:3600,dropped:36,worst_presented_us:33334};
 assert.deepEqual(shapeInteractionEvent('render.native_frame_summary',row).properties,row);
 for(const patch of [{expected:0},{dropped:3600},{dropped:-1},{worst_presented_us:0},{source:'js'},{path:'/feed'}])assert.equal(shapeInteractionEvent('render.native_frame_summary',{...row,...patch}),null);
});
