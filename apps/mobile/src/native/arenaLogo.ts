/** Private attendance screens must not fetch arbitrary third-party tracking pixels. */
export function arenaPublicLogo(value:unknown,projectUrl:string|undefined):string|null{
 if(typeof value!=="string"||value.length>2048||!projectUrl)return null;
 try{
  const project=new URL(projectUrl),url=new URL(value);
  if(project.protocol!=="https:"||url.protocol!=="https:"||url.origin!==project.origin||url.username||url.password||url.search||url.hash||!url.pathname.startsWith("/storage/v1/object/public/")||!(/\.(png|jpe?g|webp)$/i.test(url.pathname)))return null;
  return url.href;
 }catch{return null;}
}
