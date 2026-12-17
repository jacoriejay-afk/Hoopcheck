// Network-only verification. No database or storage credentials, no writes.
import fs from 'node:fs/promises';
import { reviewedEntryFor } from './team-logo-review-policy.mjs';
const manifest = JSON.parse(await fs.readFile(new URL('./reviewed-team-logo-manifest.json', import.meta.url),'utf8'));
const entries = manifest.entries;
if (!Array.isArray(entries) || !entries.length) throw Error('No reviewed logo entries');
const checked = new Map();
let failures=0;
for (const entry of entries) {
  try {
    if (!reviewedEntryFor({__table:entry.table,id:entry.teamId,name:entry.teamName,country:entry.country},manifest)) throw Error('Invalid reviewed identity or rights evidence');
    // This preflight currently checks Wikimedia raster assets only; other hosts use manual review.
    const url=new URL(entry.imageUrl);
    if(url.protocol!=='https:' || url.hostname!=='upload.wikimedia.org' || url.port || !url.pathname.endsWith('.png')) throw Error('Asset requires manual network verification');
    let info=checked.get(entry.imageUrl);
    if (!info) {
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'HoopCheckLogoReview/1.0 (https://hoopcheck.online)'}});
      if(!response.ok || response.headers.get('content-type')?.split(';')[0]!=='image/png') throw Error('Unexpected image response: '+response.status);
      const length=Number(response.headers.get('content-length'));
      if(length>5*1024*1024) throw Error('Asset too large');
      const data=Buffer.from(await response.arrayBuffer());
      if(data.length<1024 || data.length>5*1024*1024 || !data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || data.toString('ascii',12,16)!=='IHDR') throw Error('Invalid PNG');
      const width=data.readUInt32BE(16),height=data.readUInt32BE(20);
      if(width<64||height<64)throw Error('Asset too small');
      info={width,height,bytes:data.length};
      checked.set(entry.imageUrl,info);
    }
    console.log(JSON.stringify({table:entry.table,id:entry.teamId,name:entry.teamName,status:'VERIFIED_BYTES',...info}));
  } catch(error){failures++;console.error(JSON.stringify({table:entry.table,id:entry.teamId,name:entry.teamName,status:'HOLD',reason:String(error)}));}
}
if(failures)process.exitCode=1;
