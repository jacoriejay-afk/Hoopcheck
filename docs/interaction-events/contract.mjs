const feedTabs = ['all','following','explore','saved'];
const buckets = ['under_100','100_to_299','300_to_599','600_to_1499','1500_or_more'];
const result = ['confirmed','rejected','unconfirmed'];
const vocabulary = new Map([
 ['navigation.route_shown',{surface:['home','feed','directory','profile','group','studio','market']}],
 ['navigation.tab_reselected',{surface:['feed'],tab:feedTabs,intent:['top','refresh']}],
 ['feed.check_feedback',{intent:['check','uncheck'],latency:buckets}],
 ['feed.check_result',{outcome:result}],
 ['feed.publish_result',{outcome:result}],
 ['stories.media_displayed',{kind:['photo','video']}],
 ['camera.capture_result',{kind:['photo','video'],outcome:result}],
 ['reels.playback_result',{outcome:['started','completed','rejected','unconfirmed']}],
 ['startup.content_painted',{mode:['cold','warm'],latency:buckets}]
]);

export function durationBucket(ms){
 if (typeof ms!=='number'||!Number.isFinite(ms)||ms<0)return null;
 return buckets[ms<100?0:ms<300?1:ms<600?2:ms<1500?3:4];
}

/** Validation only. No listeners, transport, clock, persistence, or sender. */
export function shapeInteractionEvent(name,properties) {
 if(typeof name!=='string'||!vocabulary.has(name)||properties===null||typeof properties!=='object'||Array.isArray(properties))return null;
 const prototype=Object.getPrototypeOf(properties);
 if(prototype!==Object.prototype&&prototype!==null)return null;
 const fields=vocabulary.get(name),entries=Object.entries(Object.getOwnPropertyDescriptors(properties));
 if(entries.length!==Object.keys(fields).length||Reflect.ownKeys(properties).length!==entries.length)return null;
 if(entries.some(([key,descriptor])=>!Object.hasOwn(fields,key)||!Object.hasOwn(descriptor,'value')||!fields[key].includes(descriptor.value)))return null;
 return Object.freeze({version:1,name,properties:Object.freeze(Object.fromEntries(entries.map(([key,descriptor])=>[key,descriptor.value])))});
}
