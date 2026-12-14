import test from "node:test";import assert from "node:assert/strict";
import {screenFeedCaption,screenRecentFeedPosts} from "../../../lib/hoopfeed/post-screening.ts";
const now=Date.parse("2026-12-13T12:00:00Z"),created_at=new Date(now-1000).toISOString();
const candidate={body:"Great team effort in tonight's basketball game",post_kind:"discussion",community_visible:true};
test("same-account duplicate checks preserve distinct media and scores",()=>{
 const row={...candidate,created_at};
 assert.equal(screenRecentFeedPosts(candidate,[row],now).code,"duplicate");
 assert.equal(screenRecentFeedPosts({...candidate,body:candidate.body.toUpperCase()},[row],now).code,"duplicate");
 for(const change of [{video_url:"new.mp4"},{image_url:"new.jpg"},{post_location:"Baku"},{game_day_score_for:80},{club_id:"new"},{post_kind:"poll",poll_options:["A","B"]},{community_visible:false}])assert.equal(screenRecentFeedPosts({...candidate,...change},[row],now),null);
 assert.equal(screenRecentFeedPosts({body:"82-79"},[{body:"82-79",created_at}],now),null);
 assert.equal(screenRecentFeedPosts(candidate,[{...row,created_at:new Date(now-600001).toISOString()}],now),null);
});
test("bounded posting bursts and repeated link spam are detected",()=>{
 assert.equal(screenRecentFeedPosts(candidate,Array(8).fill({created_at}),now).code,"rate");
 assert.equal(screenRecentFeedPosts(candidate,Array(24).fill({created_at:new Date(now-120000).toISOString()}),now).code,"rate");
 assert.equal(screenFeedCaption(Array(5).fill("https://example.com").join(" ")).code,"spam");
 assert.equal(screenFeedCaption("Highlights https://example.com and #GameDay"),null);
});
