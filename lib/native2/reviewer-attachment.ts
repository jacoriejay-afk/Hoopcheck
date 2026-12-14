/** Accept only an attachment signed by the configured private storage origin.
 * Never render evidence inline or accept a public, external or redirect URL. */
export function safeVerificationAttachment(value:unknown,base:string):{url:string;name:string}|null {
 if(!value||typeof value!=="object"||!("url" in value)||typeof value.url!=="string"||value.url.length>8192||!("expiresIn" in value)||value.expiresIn!==60)return null;
 try{
  const url=new URL(value.url),origin=new URL(base);
  const match=/^\/storage\/v1\/object\/sign\/native2-verification-videos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|mov)$/i.exec(url.pathname);
  if(origin.protocol!=="https:"||url.protocol!=="https:"||url.origin!==origin.origin||url.username||url.password||url.hash||!match||!url.searchParams.get("token"))return null;
  const name="hoopcheck-verification."+match[1].toLowerCase();
  if(url.searchParams.getAll("download").length!==1||url.searchParams.get("download")!==name)return null;
  return {url:url.href,name};
 }catch{return null;}
}
