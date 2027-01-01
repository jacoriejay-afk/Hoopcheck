export const TEST_ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co";
export const FUNCTION_PATH="/functions/v1/ordinary-queue-signed-qualification";
const sha=/^[a-f0-9]{40}$/;
export function validPins(p){
 try {
  const url=new URL(p.browserOrigin);
  return url.origin===p.browserOrigin && url.protocol==="https:" &&
    /^[a-z0-9-]+\.vercel\.app$/.test(url.hostname) && sha.test(p.sourceSha);
 }catch{return false;}
}
