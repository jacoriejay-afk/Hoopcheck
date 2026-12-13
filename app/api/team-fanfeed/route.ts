import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";
import { inspectEvidenceFile } from "../../../lib/security/evidence-file";
import { teamFanfeedMode, mayPublishTeamFanfeedDirectory } from "../../../lib/team-hq/team-fanfeed-mode.mjs";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MODE=teamFanfeedMode(process.env.NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED,process.env.TEAM_HQ_CAPABILITIES_ACCEPTED);
const STAFF_ACCEPTED=MODE==="scoped";
const WOMENS_FANFEED_ACCEPTED=process.env.TEAM_HQ_WOMENS_FANFEED_ACCEPTED==="true";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing server Supabase configuration.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function moderate(body: string, imageDataUrl?: string) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { allowed: false, status: 503, message: "Safety moderation is temporarily unavailable." };
  try {
    const input: any[] = [{ type: "text", text: body }];
    if (imageDataUrl) input.push({ type: "image_url", image_url: { url: imageDataUrl } });
    const response = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "omni-moderation-latest", input }),
      signal: AbortSignal.timeout(20000), cache: "no-store",
    });
    if (!response.ok) return { allowed: false, status: 502, message: "Safety moderation is temporarily unavailable." };
    const result = (await response.json().catch(() => null))?.results?.[0];
    if (!result || typeof result.flagged !== "boolean") return { allowed: false, status: 502, message: "Safety moderation returned no valid result." };
    if (result.flagged) return { allowed: false, status: 400, message: "This update was blocked by HoopCheck safety moderation." };
    return { allowed: true, status: 200, message: "ok" };
  } catch {
    return { allowed: false, status: 502, message: "Safety moderation is temporarily unavailable." };
  }
}

export async function POST(request: Request) {
  // A partially activated directory must never fall back to the ID-only service writer.
  if (MODE==="held") return NextResponse.json({allowed:false,message:"Club posting is temporarily unavailable."},{status:503});
  let uploadedPath: string | null = null;
  let db: ReturnType<typeof adminClient> | null = null;
  try {
    const token = (request.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!token || token.length>8192) return NextResponse.json({ allowed: false, message: "Sign in is required." }, { status: 401 });
    db = adminClient();
    const { data: userData, error: userError } = await db.auth.getUser(token);
    const user = userData?.user;
    if (userError || !user) return NextResponse.json({ allowed: false, message: "Your session is invalid." }, { status: 401 });
    const { data: profile, error: profileError } = await db.from("profiles").select("account_type").eq("id", user.id).maybeSingle();
    if (profileError || !profile || profile.account_type === "fan") return NextResponse.json({ allowed: false, message: "This action is not available to fan accounts." }, { status: 403 });

    const form = await request.formData();
    const teamId = String(form.get("team_id") || "");
    const directory = form.get("directory");
    // The legacy publication RPC has no directory parameter, so legacy
    // mode stays men-only. Scoped mode publishes through the
    // directory-bound writer (team_hq_publish_moderated_update_scoped),
    // which binds directory + club inside the database; a women's grant
    // is still never used to publish into the men's ID-only feed.
    if (!mayPublishTeamFanfeedDirectory(MODE,directory,WOMENS_FANFEED_ACCEPTED))
      return NextResponse.json({ allowed:false, message:"Official posting is unavailable for this directory." }, { status:403 });
    const body = String(form.get("body") || "").trim();
    const image = form.get("image");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(teamId))
      return NextResponse.json({ allowed: false, message: "Choose a valid team profile." }, { status: 400 });
    if (!body || body.length > 1000)
      return NextResponse.json({ allowed: false, message: "Write an update between 1 and 1,000 characters." }, { status: 400 });
    if (image !== null && (!(image instanceof File) || !["image/jpeg","image/png","image/webp"].includes(image.type) || image.size > MAX_IMAGE_BYTES))
      return NextResponse.json({ allowed: false, message: "Choose a JPG, PNG, or WebP image up to 4 MB." }, { status: 400 });

    const caller=STAFF_ACCEPTED?createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||"",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+token}}}):null;
    const directoryKey=directory==="women"?"women":"men";
    async function authorized(){
      if(caller){const check=await caller.rpc("team_hq_can_manage",{p_directory:directoryKey,p_club:teamId});return !check.error&&check.data===true;}
      const {data:claim,error}=await db!.from("profile_claim_requests").select("id").eq("entity_type","team").eq("entity_id",teamId).eq("requester_id",user!.id).eq("status","approved").maybeSingle();
      return !error&&!!claim;
    }
    if(!await authorized())return NextResponse.json({allowed:false,message:"An approved club grant is required."},{status:403});

    let imageDataUrl: string | undefined;
    let bytes: Buffer | undefined;
    if (image instanceof File) {
      const detected = await inspectEvidenceFile(image);
      if (!detected || detected.mime !== image.type)
        return NextResponse.json({allowed:false,message:"The image content does not match its file type."},{status:400});
      bytes = Buffer.from(await image.arrayBuffer());
      imageDataUrl = "data:" + image.type + ";base64," + bytes.toString("base64");
    }
    const moderation = await moderate(body, imageDataUrl);
    if (!moderation.allowed) return NextResponse.json({ allowed: false, message: moderation.message }, { status: moderation.status });

    let imageUrl: string | null = null;
    if (image instanceof File && bytes) {
      const extension = image.type === "image/jpeg" ? "jpg" : image.type === "image/png" ? "png" : "webp";
      uploadedPath = "team-posts/" + teamId + "/" + user.id + "/" + randomUUID() + "." + extension;
      const { error: uploadError } = await db.storage.from("hoopfeed-private-images").upload(uploadedPath, bytes, {
        contentType: image.type, cacheControl: "31536000", upsert: false,
      });
      if (uploadError) return NextResponse.json({ allowed: false, message: "The approved image could not be uploaded." }, { status: 400 });
      imageUrl = "hoopfeed-private-images/" + uploadedPath;
    }

    if(!await authorized()){
      if(uploadedPath){await db.storage.from("hoopfeed-private-images").remove([uploadedPath]);uploadedPath=null;}
      return NextResponse.json({allowed:false,message:"Club authorization changed."},{status:403});
    }
    const {data:post,error}=STAFF_ACCEPTED
      ? directory==="women"
        ? await db.rpc("team_hq_publish_moderated_update_scoped",{p_actor:user.id,p_directory:"women",p_team:teamId,p_body:body,p_image:imageUrl})
        : await db.rpc("team_hq_publish_moderated_update",{p_actor:user.id,p_team:teamId,p_body:body,p_image:imageUrl})
      : await db.from("team_fanfeed_posts").insert({team_id:teamId,author_id:user.id,body,image_url:imageUrl,status:"published"}).select("id,team_id,body,image_url,created_at,status").single();
    if (error || !post) {
      if (uploadedPath) await db.storage.from("hoopfeed-private-images").remove([uploadedPath]);
      uploadedPath = null;
      return NextResponse.json({ allowed: false, message: "Your official update could not be published." }, { status: 400 });
    }
    uploadedPath = null;
    return NextResponse.json({ allowed: true, post });
  } catch (error) {
    if (db && uploadedPath) {
      try { await db.storage.from("hoopfeed-private-images").remove([uploadedPath]); } catch { /* best-effort cleanup */ }
    }
    console.error("Team FanFeed publishing failed", error);
    return NextResponse.json({ allowed: false, message: "Team FanFeed could not complete the request." }, { status: 500 });
  }
}
