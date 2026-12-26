// Decoder subprocess boundary: never inherit Supabase/API/database secrets.
// This minimizes accidental environment disclosure; it is not a sandbox or
// a substitute for the existing protocol restrictions and a reviewed host.
export function storyDecoderEnv(host=process.env){
 return {PATH:typeof host.PATH==="string"&&host.PATH.length?host.PATH:"/usr/bin:/bin",LANG:"C",LC_ALL:"C"};
}
