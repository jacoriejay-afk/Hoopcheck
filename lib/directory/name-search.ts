import { directoryHints } from "./search-hints.ts";
export type DirectoryGender = "mens" | "womens";
const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g,"ss").replace(/æ/g,"ae").replace(/œ/g,"oe").replace(/ø/g,"o").replace(/ł/g,"l").replace(/ı/g,"i").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const greek: Record<string,string> = {α:"a",β:"v",γ:"g",δ:"d",ε:"e",ζ:"z",η:"i",θ:"th",ι:"i",κ:"k",λ:"l",μ:"m",ν:"n",ξ:"x",ο:"o",π:"p",ρ:"r",σ:"s",ς:"s",τ:"t",υ:"y",φ:"f",χ:"ch",ψ:"ps",ω:"o"};
export function greekSearchSpelling(value: string): string {
  return fold(value).replace(/ου/g,"ou").replace(/αι/g,"ai").replace(/ει/g,"ei").replace(/οι/g,"oi").replace(/[\u03b1-\u03c9]/g, char => greek[char] ?? char);
}
const searchable = (value:string) => {
  const plain=fold(value), roman=greekSearchSpelling(value);
  return plain===roman ? [plain] : [plain,roman];
};
const hints=directoryHints.map(([country,gender,name,id,...aliases]) => ({country,gender,name,id,keys:[...new Set([name,...aliases].flatMap(searchable))]}));
const fieldsAllowed=new Set(["name","country","city","league_name","level"]);
/** A single PostgREST OR filter, not an independent unpaged result set.
 * Hints are bounded and country/gender scoped. Unreviewed names never become
 * records. The ordinary name search remains available even without a hint.
 */
export function directoryNameFilter(input:string, fields:readonly string[], gender?:DirectoryGender, country?:string|null):string {
  const clean=input.normalize("NFC").replace(/[,%_"()\\*]/g," ").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,120);
  if(!clean) return "";
  const parts=fields.filter(field=>fieldsAllowed.has(field)).map(field=>field+".ilike.%"+clean+"%");
  if(!gender||!fields.includes("name")) return parts.join(",");
  const key=fold(clean);
  if(key.length<3) return parts.join(",");
  const target=country?fold(country):"";
  const ranked=hints.filter(row=>row.gender===gender&&(!target||fold(row.country)===target))
    .map(row=>({row,rank:row.keys.some(k=>k===key)?0:row.keys.some(k=>(" "+k+" ").includes(" "+key+" "))?1:row.keys.some(k=>k.includes(key))?2:3}))
    .filter(item=>item.rank<3).sort((a,b)=>a.rank-b.rank||a.row.name.localeCompare(b.row.name)||a.row.country.localeCompare(b.row.country)||(a.row.id??"").localeCompare(b.row.id??""));
  // Exact source labels are quoted, and IDs are validated. Never create a new
  // directory identity or infer that two source entries represent one club.
  const seen=new Set<string>();
  for(const {row} of ranked) {
    if(seen.size>=12) break;
    const clause=row.id&&/^[0-9a-f-]{36}$/i.test(row.id)
      ? "and(country.eq."+JSON.stringify(row.country)+",id.eq."+row.id+")"
      : "and(country.eq."+JSON.stringify(row.country)+",name.eq."+JSON.stringify(row.name)+")";
    seen.add(clause);
  }
  return [...parts,...seen].join(",");
}

/** Client-side matching for already-loaded, active women's directory records. */
export function matchesDirectoryName(row:{id:string;name:string;country?:string|null;city?:string|null;league_name?:string|null},input:string,gender:DirectoryGender):boolean {
  const key=fold(input);
  if(!key) return !input.trim();
  if([row.name,row.country??"",row.city??"",row.league_name??""].some(value=>searchable(value).some(k=>k.includes(key)))) return true;
  return key.length>=3 && hints.some(h=>h.gender===gender&&h.country===row.country&&(h.id?h.id===row.id:h.name===row.name)&&h.keys.some(k=>k.includes(key)));
}
