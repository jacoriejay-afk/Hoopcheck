/* eslint-disable @typescript-eslint/no-require-imports -- Synthetic browser fixture only. */
const assert=require("node:assert/strict");

function fulfillUnreadCount(route,{uid,token,count}){
 const req=route.request(), url=new URL(req.url());
 assert.equal(url.origin+url.pathname,"https://fixture.supabase.co/rest/v1/notifications");
 assert.equal(req.method(),"HEAD","The header badge must not read notification contents");
 assert.equal(req.headers().authorization,"Bearer "+token);
 assert.match(req.headers().prefer??"",/(?:^|,\s*)count=exact(?:,|$)/);
 assert.deepEqual([...url.searchParams.entries()].sort(),[
  ["read_at","is.null"],["select","id"],
  ["target_type","not.in.(conversation,contact_request,dm2_conversation,private_group_event)"],["user_id","eq."+uid],
 ]);
 assert.ok(Number.isSafeInteger(count)&&count>=0);
 return route.fulfill({status:200,headers:{
  "access-control-allow-origin":"*","access-control-expose-headers":"content-range","content-range":"*/"+count,
 }});
}
module.exports={fulfillUnreadCount};
