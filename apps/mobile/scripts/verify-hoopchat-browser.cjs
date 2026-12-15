/* eslint-disable @typescript-eslint/no-require-imports -- Isolated Expo web messaging fixture. */
const { chromium }=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {capture,viewport}=require("./compact-layout.cjs");
const base=process.env.NATIVE_TEST_URL||"http://127.0.0.1:8165";
const output=process.env.HOOPCHAT_SCREENSHOTS||"/tmp/hoopchat-shots";
assert.ok(["127.0.0.1","localhost"].includes(new URL(base).hostname));
const self="11111111-1111-4111-8111-111111111111",peer="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333",requester="44444444-4444-4444-8444-444444444444";
const primary="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",secondary="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",pending="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const user={id:self,aud:"authenticated",role:"authenticated",email:"fixture@example.test",user_metadata:{account_type:"player"}};
const createRow=(request_id,sender_id,body,i)=>({id:`dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12,"0")}`,request_id,sender_id,body,created_at:new Date(Date.UTC(2026,11,11,17,30+i)).toISOString(),attachment_path:null,attachment_kind:null,attachment_mime:null,attachment_size_bytes:null,attachment_duration_ms:null,moderation_status:"approved"});
const requests=[
 {id:primary,requester_id:self,player_id:peer,message:"Good to connect after the camp.",status:"accepted",created_at:"2026-12-11T15:00:00Z"},
 {id:secondary,requester_id:self,player_id:other,message:null,status:"accepted",created_at:"2026-12-11T14:00:00Z"},
 {id:pending,requester_id:requester,player_id:self,message:"I watched your highlights. Are you free to talk about our summer camp?",status:"pending",created_at:"2026-12-11T13:00:00Z"}
];
const profiles=[[peer,"Maya Brooks","maya.b",true],[other,"Luka Petrovic","lukap",false],[requester,"Jordan Ellis","jordan.ellis",false]]
 .map(([id,display_name,username,player_verified])=>({id,display_name,username,player_verified,avatar_url:null,avatar_moderation_status:null}));
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox"]});
 try {for(const theme of ["light","dark"]){
 const entries=[
  createRow(primary,peer,"Coach confirmed the gym for tomorrow.",1),
  createRow(primary,peer,"Doors open at 8. Bring both jerseys.",2),
  createRow(primary,self,"Perfect. I’m bringing the guards over early.",3),
  createRow(primary,self,"I’ll send the roster after practice.",4),
  createRow(primary,peer,"Got it. I’ll save you a court.",5),
  createRow(secondary,other,"Good luck in the next round!",1)
 ].map((row,i)=>i===5?{...row,id:"dddddddd-dddd-4ddd-8ddd-000000000006"}:row);
 let read=false,failSend=true,uploads=0,writes=[];
 const context=await browser.newContext({viewport,colorScheme:theme,reducedMotion:"reduce",permissions:[]});
 await context.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url()),body=()=>JSON.parse(req.postData()||"{}");
  const json=(x,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(x)});
  if(url.origin===new URL(base).origin)return route.continue();
  if(url.hostname==="api.test"&&url.pathname==="/api/mobile/bootstrap")return json({user:{id:self,displayName:"Fixture Player",accountType:"player"},entitlements:{tier:"free",hasPaidMembership:false}});
  if(url.hostname!=="fixture.supabase.co")return route.abort();
  if(url.pathname==="/auth/v1/user")return json(user);
  if(url.pathname==="/rest/v1/rpc/get_own_profile")return json({id:self,display_name:"Fixture Player",username:"fixture",account_type:"player",preferred_language:"en",profile_visibility:"public"});
  if(url.pathname==="/rest/v1/rpc/get_hoopchat_unread")return json(body().p_request_ids.map(id=>({request_id:id,unread_count:id===primary&&!read?1:0})));
  if(url.pathname==="/rest/v1/rpc/mark_hoopchat_read"){assert.equal(body().p_request_id,primary);read=true;return json(true);}
  if(url.pathname==="/rest/v1/rpc/hoop_group_directory_page")return json({spaces:[],joined:[],channels:[],next:null,has_more:false});
  if(url.pathname==="/rest/v1/user_blocks")return json(req.headers().accept?.includes("vnd.pgrst.object")?null:[]);
  if(url.pathname==="/rest/v1/profiles")return json(profiles);
  if(url.pathname.startsWith("/storage/v1/object/hoopchat-attachments/")&&req.method()==="POST"){
   assert.ok(url.pathname.startsWith(`/storage/v1/object/hoopchat-attachments/${primary}/`));
   assert.match(req.headers().authorization,/^Bearer /);
   assert.equal(req.headers()["x-upsert"],"false");
   uploads++;
   return json({Key:url.pathname.split("/storage/v1/object/")[1]});
  }
  if(url.pathname==="/rest/v1/player_contact_requests"){
   const id=url.searchParams.get("id")?.slice(3);
   return json(id?requests.find(row=>row.id===id)||null:requests);
  }
  if(url.pathname==="/rest/v1/player_contact_messages"){
   const target=url.searchParams.get("request_id");
   if(req.method()==="POST"){
    const posted=body();writes.push(posted);assert.equal(posted.request_id,primary);assert.equal(posted.sender_id,self);
    if(failSend){failSend=false;return json({code:"23514",message:"Temporary fixture rejection"},400);}
    const row={...createRow(primary,self,posted.body,posted.attachment_kind?9:8),...posted};
    if(!entries.some(value=>value.id===row.id))entries.push(row);
    return json(row,201);
   }
   const subset=entries.filter(row=>!target||target.startsWith("eq.")?(!target||target===`eq.${row.request_id}`):target.includes(row.request_id));
   const id=url.searchParams.get("id")?.slice(3);
   if(id)return json(subset.find(row=>row.id===id)||null);
   return json(subset.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)));
  }
  return json([]);
 });
 const token=Buffer.from('{"alg":"HS256"}').toString("base64url")+"."+Buffer.from(JSON.stringify({sub:self,aud:"authenticated",exp:Math.floor(Date.now()/1000)+3600,role:"authenticated"})).toString("base64url")+".fixture";
 const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(({token,user,theme})=>{
   localStorage.setItem("sb-fixture-auth-token",JSON.stringify({access_token:token,refresh_token:"fixture",token_type:"bearer",expires_at:Math.floor(Date.now()/1000)+3600,user}));
   localStorage.setItem("hoopcheck:device-preferences:v1",JSON.stringify({haptics:false,appLock:false,onboardingDone:true}));
 },{token,user,theme});
 const shot=async name=>{await page.evaluate(()=>document.fonts.ready);await capture(page,{path:`${output}/${name}-${theme}.png`});};
 await page.goto(base+"/messages");
 const row=(name)=>page.getByTestId("hoopchat-conversation-row").filter({hasText:name});
 await row("Maya Brooks").waitFor();
 await page.getByRole("tab",{name:"Unread",exact:true}).waitFor();
 await shot("01-inbox");
 await page.getByRole("tab",{name:"Unread",exact:true}).click();
 assert.equal(await row("Luka Petrovic").count(),0);
 await page.getByRole("tab",{name:"Requests",exact:true}).click();
 await row("Jordan Ellis").waitFor();
 assert.equal(await row("Maya Brooks").count(),0);
 await shot("02-message-requests");
 await row("Jordan Ellis").click();
 await page.getByRole("button",{name:"Accept request",exact:true}).waitFor();
 assert.equal(await page.getByTestId("hoopchat-pinned-composer").count(),0);
 await page.getByRole("button",{name:"Back to inbox",exact:true}).click();
 await page.getByRole("tab",{name:"All",exact:true}).click();
 const inboxSearch=page.getByRole("textbox",{name:"Search conversations by name or username"});
 await inboxSearch.fill("no-such-checked-conversation");
 await page.getByText("No matching results.",{exact:true}).waitFor();
 assert.equal(await row("Maya Brooks").count(),0);
 await inboxSearch.fill("save you a court");
 await row("Maya Brooks").waitFor();
 assert.equal(await row("Luka Petrovic").count(),0);
 await row("Maya Brooks").click();
 await page.getByText("Got it. I’ll save you a court.",{exact:true}).waitFor();
 await page.getByText("Unread",{exact:true}).waitFor();
 const input=page.getByRole("textbox",{name:"Write a message…"});
 const composer=()=>page.getByTestId("hoopchat-pinned-composer").boundingBox();
 const pinned=await composer();
 await page.getByTestId("hoopchat-transcript-scroll").evaluate(node=>node.scrollTop=0);
 assert.equal((await composer()).y,pinned.y);
 await shot("03-conversation");
 await page.getByRole("button",{name:"Message tools",exact:true}).click();
 await page.getByTestId("hoopchat-attachment-menu").getByRole("button",{name:"Photo library",exact:true}).waitFor();
 await shot("04-attachment-tools");
 await page.getByRole("button",{name:"Message tools",exact:true}).click();
 await page.getByRole("button",{name:"Customize chat",exact:true}).click();
 await page.getByRole("button",{name:"Courtside",exact:true}).click();
 await page.getByRole("switch").click();
 await shot("05-chat-customization");
 await page.getByRole("button",{name:"Customize chat",exact:true}).click();
 await input.fill("I’ll be there before warmups.");
 await page.getByRole("button",{name:"Send",exact:true}).click();
 await page.getByText("Delivery could not be confirmed. You can retry the same message.",{exact:true}).waitFor();
 assert.equal(await input.inputValue(),"I’ll be there before warmups.");
 assert.equal(writes.length,1);
 await page.getByRole("button",{name:"Send",exact:true}).click();
 await page.getByTestId("hoopchat-transcript-scroll").getByText("I’ll be there before warmups.",{exact:true}).waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll("textarea")].some(n=>n.value===""));
 assert.equal(writes.length,2);
 assert.equal(writes[0].id,writes[1].id,"Retry must not generate another message ID");
 await page.getByRole("button",{name:"Conversation details",exact:true}).click();
 await page.getByRole("button",{name:"Mark as read",exact:true}).click();
 await page.getByTestId("hoopchat-transcript-scroll").getByRole("heading",{name:"Unread",exact:true}).waitFor({state:"detached"});
 assert.equal(read,true);
 await page.getByRole("button",{name:"Pin conversation",exact:true}).click();
 await page.getByRole("button",{name:"Unpin conversation",exact:true}).waitFor();
 await page.getByRole("button",{name:"Archive conversation",exact:true}).click();
 await page.getByRole("button",{name:"Restore conversation",exact:true}).waitFor();
 await page.getByRole("button",{name:"Back to inbox",exact:true}).click();
 await page.getByRole("tab",{name:"Archived",exact:true}).click();
 await page.getByRole("textbox",{name:"Search conversations by name or username"}).fill("");
 await row("Maya Brooks").click();
 await page.getByText("I’ll be there before warmups.",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Conversation details",exact:true}).click();
 await page.getByRole("button",{name:"Restore conversation",exact:true}).click();
 await page.getByRole("button",{name:"Pin conversation",exact:true}).waitFor();
 await page.getByRole("button",{name:"Message tools",exact:true}).click();
 const [fileChooser]=await Promise.all([page.waitForEvent("filechooser"),page.getByRole("button",{name:"Photo library",exact:true}).click()]);
 await fileChooser.setFiles({name:"hoopchat.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XG7sAAAAASUVORK5CYII=","base64")});
 const tools=page.getByTestId("hoopchat-attachment-menu");
 await tools.getByRole("button",{name:"Send",exact:true}).waitFor();
 assert.equal(uploads,0,"Photo selection does not send or upload the file");
 await tools.getByRole("button",{name:"Send",exact:true}).click();
 await page.getByText("Attachment · in review",{exact:true}).waitFor();
 assert.equal(uploads,1);
 assert.equal(writes.at(-1).moderation_status,"pending");
 assert.deepEqual(errors,[]);
 console.log(`HoopChat ${theme}: inbox, read filter, request gating, content search, pinned composer, tools, chat styles, same-ID retry, read sync, archive/restore, and explicit private photo submission passed`);
 await context.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
