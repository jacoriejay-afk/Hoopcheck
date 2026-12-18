// Shared public URL, format and copy only. Authority is decided on the server.
export type ShareCardKind="player"|"team"|"womens-team";
export type ShareCardFormat="portrait"|"square";
export const shareCardOrigin="https://hoopcheck.online";
export const shareCardAccent="#FF5A1F";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type ShareCardSubject={kind:ShareCardKind;id:string};
export const shareCardSubject=(kind:unknown,id:unknown):ShareCardSubject|null=>
  (kind==="player"||kind==="team"||kind==="womens-team")&&typeof id==="string"&&uuid.test(id)?{kind,id:id.toLowerCase()}:null;
export const shareCardType=(subject:ShareCardSubject)=>subject.kind==="player"?"player":"team";
export function shareCardPath(subject:ShareCardSubject){
  const segment=subject.kind==="player"?"players":subject.kind==="team"?"teams":"womens";
  return "/"+segment+"/"+subject.id;
}
export function shareCardLink(subject:ShareCardSubject){
  return shareCardOrigin+shareCardPath(subject)+"?utm_source=sharecard&utm_medium=image&utm_campaign="+shareCardType(subject);
}
export function shareCardRequest(subject:ShareCardSubject,format:ShareCardFormat="portrait",availability=false){
  return "/api/share-card?"+new URLSearchParams({kind:subject.kind,id:subject.id,format,...(availability?{availability:"1"}:{})});
}
export function shareCardDimensions(format:ShareCardFormat){
  return {width:1080,height:format==="square"?1080:1350};
}
export function attributedShareCardOpen(pathname:string,params:URLSearchParams){
  const match=/^\/(players|teams|womens)\/([^/]+)\/?$/.exec(pathname);
  const subject=match&&shareCardSubject(match[1]==="players"?"player":match[1]==="teams"?"team":"womens-team",match[2]);
  if(!subject||params.get("utm_source")!=="sharecard"||params.get("utm_medium")!=="image"||params.get("utm_campaign")!==shareCardType(subject))return null;
  return {subject_type:shareCardType(subject),subject_id:subject.id};
}
