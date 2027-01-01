const fail=()=>{throw Error("Private media qualification held");};
const project="oibsppyngtbfaitlxlvl";
export const origin="https://"+project+".supabase.co";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function protectedContext(env=process.env){
 if(env.GITHUB_REPOSITORY!=="jacoriejay-afk/Hoopcheck"||
  env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.GITHUB_REF!=="refs/heads/main"||
  env.GITHUB_RUN_ATTEMPT!=="1"||
  env.GITHUB_WORKFLOW_REF!=="jacoriejay-afk/Hoopcheck/.github/workflows/private-media-qualification.yml@refs/heads/main"||
  !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA??"")||!/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID??"")||
  !uuid.test(env.HC_MEDIA_QUAL_RUN_ID??"")||!uuid.test(env.HC_MEDIA_QUAL_FENCE??""))fail();
 const serviceKey=env.HC_MEDIA_QUAL_SERVICE_ROLE_KEY;
 if(typeof serviceKey!=="string"||serviceKey.length>8192)fail();
 try{
  const parts=serviceKey.split(".");
  if(parts.length!==3||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))fail();
  const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
  if(claims.role!=="service_role"||claims.ref!==project)fail();
 }catch{fail();}
 return {projectOrigin:origin,serviceKey,runId:env.HC_MEDIA_QUAL_RUN_ID,
  fence:env.HC_MEDIA_QUAL_FENCE,revision:env.GITHUB_SHA,githubRun:env.GITHUB_RUN_ID};
}
