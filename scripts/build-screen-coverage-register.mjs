/** Read-only inventory of Next and Expo source; enumeration is not acceptance. */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const options=process.argv.slice(2);
const write=options.includes("--write");
const root=(path)=>join(project,path);
function list(dir){
 return readdirSync(dir,{withFileTypes:true}).flatMap(row=>row.isDirectory()?list(join(dir,row.name)):row.isFile()?[join(dir,row.name)]:[]);
}
const indications={
  forms:/\b(?:TextInput|KeyboardAvoidingView|form\s|FormData|Input)\b/,
  dialogs:/\b(?:Modal|BottomSheet|Dialog|Sheet|Alert\.alert)\b/,
  loading:/\b(?:HoopLoading|HoopCheckLoading|Skeleton|ActivityIndicator|loading)\b/,
  empty:/\b(?:ListEmptyComponent|emptyState|emptyCopy)\b|\b(?:no results|no matches|no data)\b/i,
  errors:/\b(?:errorMessage|loadError|loadFailed|role="alert"|accessibilityRole="alert")/i,
  access:/\b(?:entitlement|membership|(?:canUse|canRead|canWrite)[A-Z]|permissionRequired|roleRequired|requireSession)\b/i,
  gated:/\b(?:EXPO_PUBLIC|NEXT_PUBLIC)_[A-Z0-9_]+\b/,
};
const indicators=(src)=>Object.entries(indications).filter(([,re])=>re.test(src)).map(([name])=>name);
const expo=root("apps/mobile/app"),next=root("app");
const segments=(items)=>items.filter(x=>x!=="index"&&!/^\([^)]*\)$/.test(x)&&!x.startsWith("@"));
const web=list(next).filter(path=>/\/page\.(?:tsx?|jsx?)$/.test(path)).map(file=>{
  const parts=relative(next,dirname(file)).split("/").filter(Boolean);
  return {file,path:"/"+segments(parts).join("/"),platform:"Web",nested:parts.some(x=>x.startsWith("@")||/^\(\.{1,3}\)/.test(x))};
});
const native=list(expo).filter(path=>/\.(?:tsx?|jsx?)$/.test(path)&&!/(?:^|\/)(?:_layout|\+native-intent|\+html)\./.test(path)).map(file=>{
 const route=relative(expo,file).replace(/\.(tsx?|jsx?)$/,"");
 return {file,path:route==="+not-found"?"/<not-found>":"/"+segments(route.split("/")).join("/"),platform:"Expo",nested:false};
});
const routeRecord=(entry)=>({...entry,file:relative(project,entry.file),hints:indicators(readFileSync(entry.file,"utf8"))});
const all=[...web,...native].map(routeRecord).sort((a,b)=>a.platform.localeCompare(b.platform)||a.path.localeCompare(b.path)||a.file.localeCompare(b.file));
const surfaces=["components","apps/mobile/components"].flatMap(dir=>list(root(dir))).filter(file=>/\.(?:tsx?|jsx?)$/.test(file)).map(file=>{
 const src=readFileSync(file,"utf8");
 return {file:relative(project,file),hints:indicators(src)};
}).filter(row=>row.hints.includes("dialogs")||row.hints.includes("forms")).sort((a,b)=>a.file.localeCompare(b.file));
const relativePath="docs/BUILD25_SCREEN_COVERAGE.md";
const output=root(relativePath);
const start="<!-- INVENTORY START -->",end="<!-- INVENTORY END -->";
const inventory=[start,`**${web.length} web pages · ${native.length} Expo routes · ${surfaces.length} shared form/dialog component sources.**`,
"", "Source hints identify controls or states to check; they do not prove that a particular role, flag, locale, or provider state rendered. Dynamic segments are route patterns. Expo routes are shared by iOS and Android; neither is device-accepted by this list.",
"", "| Platform | Route | Source | Source hints |","|---|---|---|---|",...all.map(r=>`| ${r.platform} | \`${r.path}\` | \`${r.file}\` | ${[...(r.nested?["nested/parallel"]:[]),...r.hints].join(", ")||"—"} |`),
"", "### Shared forms, sheets and modal entry points","",...surfaces.map(r=>`- \`${r.file}\` — ${r.hints.join(", ")}`),"",end].join("\n");
if(write){
 let previous=readFileSync(output,"utf8");
 const a=previous.indexOf(start),b=previous.indexOf(end);
 if(a<0||b<a)throw Error("Coverage register markers are missing");
 writeFileSync(output,previous.slice(0,a)+inventory+previous.slice(b+end.length));
}
console.log(JSON.stringify({web:web.length,expo:native.length,sharedFormOrDialog:surfaces.length,register:relativePath}));
