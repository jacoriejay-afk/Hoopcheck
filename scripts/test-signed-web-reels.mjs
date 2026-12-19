import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {parseNativeReelCatalog} from "../lib/hoopreels/catalog-response.ts";
const now=Date.UTC(2026,11,14);
const post="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const source={provider:"mux",postId:post,playbackId:"playback_fixture",hlsUrl:"https://stream.mux.com/playback_fixture.m3u8?token=one.two.three",posterUrl:"https://image.mux.com/playback_fixture/thumbnail.jpg?token=one.two.three",width:720,height:1280,duration:5,expiresAt:now+180000};
const row={id:post,author_id:other,body:"",status:"approved",expires_at:null,shared_post_id:null,post_kind:"discussion",video_url:null,image_url:null,image_urls:null,created_at:new Date(now).toISOString(),reel_source:source};
test("shared signed catalog accepts only server-bound approved post and short-lived provider sources",()=>{
 assert.equal(parseNativeReelCatalog({configured:true,posts:[row]},now).posts[0].source.hlsUrl,source.hlsUrl);
 for(const patch of [{video_url:"private-video.mp4"},{status:"pending"},{shared_post_id:other},{post_kind:"story"},{reel_source:{...source,postId:other}},{reel_source:{...source,expiresAt:now}},{reel_source:{...source,hlsUrl:"https://fake.invalid/play.m3u8?token=one.two.three"}}]){
  assert.throws(()=>parseNativeReelCatalog({configured:true,posts:[{...row,...patch}]},now));
 }
 assert.throws(()=>parseNativeReelCatalog({configured:false,posts:[row]},now));
});
test("website viewer uses matched signed catalog only, with one foreground player and no legacy video fallback",()=>{
 const source=readFileSync(new URL("../app/reels/ReelsViewer.tsx",import.meta.url),"utf8");
 assert.match(source,/fetch\(requested \? "\/api\/hoopreels\/catalog\?post="\+encodeURIComponent\(requested\) : "\/api\/hoopreels\/catalog".*Authorization:bearer.*redirect:"error"/);
 assert.match(source,/parseNativeReelCatalog\(data,now,requested\)/);
 assert.match(source,/await verifiedBearer\(id\)!==bearer/);
 assert.match(source,/!hidden && active===post.id\?<SignedPlayback/);
 assert.match(source,/document\.addEventListener\("visibilitychange"/);
 assert.match(source,/return startSignedWebPlayback\(media,source,document,/);
 const playback=readFileSync(new URL("../lib/hoopreels/web-signed-playback.ts",import.meta.url),"utf8");
 assert.match(playback,/engine\?\.destroy\(\)[\s\S]+node\.pause\(\)[\s\S]+node\.removeAttribute\("src"\)/);
 assert.doesNotMatch(source,/HoopFeedPrivateMedia|video_url|from\("feed_posts"\)/);
 const page=readFileSync(new URL("../app/reels/page.tsx",import.meta.url),"utf8");
 assert.match(page,/NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED !== "true"/);
});

test("the signed Reel browser adapter is declared in the clean production manifest",()=>{
 const manifest=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
 const lock=JSON.parse(readFileSync(new URL("../package-lock.json",import.meta.url),"utf8"));
 assert.equal(manifest.dependencies["hls.js"],"1.7.2");
 assert.equal(lock.packages[""].dependencies["hls.js"],manifest.dependencies["hls.js"]);
 assert.equal(lock.packages["node_modules/hls.js"].version,manifest.dependencies["hls.js"]);
 assert.match(lock.packages["node_modules/hls.js"].integrity,/^sha512-/);
});
