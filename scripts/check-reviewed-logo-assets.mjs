// Network-only verification. No database or storage credentials, no writes.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { reviewedEntryFor, validReviewedWikimediaThumbnail } from './team-logo-review-policy.mjs';
import { loadPinnedLogo } from './load-pinned-logo.mjs';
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
    const extension=url.pathname.toLowerCase();
    const png=extension.endsWith('.png');
    const jpeg=/\.jpe?g$/.test(extension);
    // JPEG is eligible only when independently decoded and explicitly byte-pinned.
    if(url.protocol!=='https:' || url.port || url.username || url.password || url.search || url.hash || (url.hostname!=='upload.wikimedia.org' && !validReviewedWikimediaThumbnail(entry)) || (!png && !(jpeg && entry.assetSha256))) throw Error('Asset requires manual network verification');
    if (entry.assetSha256) {
      const asset = await loadPinnedLogo(entry);
      console.log(JSON.stringify({table:entry.table,id:entry.teamId,name:entry.teamName,status:"VERIFIED_PINNED_BYTES",width:asset.width,height:asset.height,bytes:asset.buffer.length,sha256:entry.assetSha256}));
      continue;
    }
    let info=checked.get(entry.imageUrl);
    if (!info) {
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'HoopCheckLogoReview/1.0 (https://hoopcheck.online)'}});
      const expectedMime=png?'image/png':'image/jpeg';
      if(!response.ok || response.headers.get('content-type')?.split(';')[0]!==expectedMime) throw Error('Unexpected image response: '+response.status);
      const length=Number(response.headers.get('content-length'));
      if(length>5*1024*1024) throw Error('Asset too large');
      const data=Buffer.from(await response.arrayBuffer());
      if(data.length<1024 || data.length>5*1024*1024) throw Error('Invalid image size');
      if(png && (data.length<24 || !data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || data.toString('ascii',12,16)!=='IHDR')) throw Error('Invalid PNG');
      if(jpeg && !data.subarray(0,3).equals(Buffer.from([255,216,255]))) throw Error('Invalid JPEG');
      const sha256=createHash('sha256').update(data).digest('hex');
      // For an independently decoded JPEG, the exact digest authenticates the recorded dimensions.
      const width=png?data.readUInt32BE(16):entry.assetWidth,height=png?data.readUInt32BE(20):entry.assetHeight;
      if(width<64||height<64)throw Error('Asset too small');
      info={width,height,bytes:data.length,sha256};
      checked.set(entry.imageUrl,info);
    }
    if(entry.assetSha256 && (entry.assetSha256!==info.sha256 || entry.assetWidth!==info.width || entry.assetHeight!==info.height || entry.assetBytes!==info.bytes)) throw Error('Exact reviewed asset bytes changed');
    console.log(JSON.stringify({table:entry.table,id:entry.teamId,name:entry.teamName,status:'VERIFIED_BYTES',...info}));
  } catch(error){failures++;console.error(JSON.stringify({table:entry.table,id:entry.teamId,name:entry.teamName,status:'HOLD',reason:String(error)}));}
}
if(failures)process.exitCode=1;
