/** Shared web / Expo contract. The database is the only authority for grants and balances. */
export const VOLUME01_PREVIEW = {
 description: "HoopCheck’s first 90-day season. Earn HoopPoints through eligible activity, build a HoopStreak with daily check-ins, and track your milestones in HoopPass.",
 status: "Season preview · earning and redemption are currently closed.",
 activityNote: "HoopReels and verified Arena rewards will open separately.",
 collectionNote: "Seasonal badges are separate from Founder, Premium and verified status.",
 shopNote: "Membership offers, merchandise and partner rewards are planned for later.",
 pointsNote: "HoopPoints are non-transferable, have no cash value and do not change membership access.",
} as const;
export const MILESTONES = [
 {id:"rookie",days:3,label:"Rookie",bonus:"100 HP"},
 {id:"tipoff",days:7,label:"Tip-Off",bonus:"Limited-edition badge"},
 {id:"momentum",days:14,label:"Momentum",bonus:"Profile ring"},
 {id:"playmaker",days:21,label:"Playmaker",bonus:"Profile theme"},
 {id:"allstar",days:30,label:"All-Star",bonus:"500 HP"},
 {id:"elite",days:60,label:"Elite",bonus:"Seasonal badge"},
 {id:"legend",days:90,label:"Legend",bonus:"Volume 01 collection"},
] as const;
export const STYLES = [
 {id:"ring",label:"Tip-Off ring",color:"#FF5A1F"},
 {id:"theme",label:"Courtside theme",color:"#C570FF"},
 {id:"gold-kit",label:"Gold profile kit",color:"#E5B84C"},
] as const;
export const SHOP = [
 {id:"spotlight",label:"Featured profile · 24 hours",cost:500,available:false,detail:"Discovery placement — awaiting fair ranking and fulfillment"},
 {id:"gold-kit",label:"Gold profile customization",cost:750,available:true,detail:"Permanent gold profile kit"},
 {id:"protection",label:"Streak protection",cost:1000,available:true,detail:"Restore yesterday only; one use this volume"},
 {id:"premium-7",label:"7 days of Premium",cost:2500,available:false,detail:"Membership offer — billing eligibility not enabled"},
 {id:"premium-30",label:"One month of membership",cost:null,available:false,detail:"Future capped membership reward"},
 {id:"merch",label:"Merchandise discount",cost:5000,available:false,detail:"Awaiting partner and inventory confirmation"},
 {id:"sponsor",label:"Partner gear, training and tickets",cost:null,available:false,detail:"Future sponsored rewards"},
] as const;
export const EARNING = [
 {id:"checkin",label:"Daily check-in",points:10,detail:"Once per UTC day"},
 {id:"profile",label:"Complete profile",points:100,detail:"Once per volume"},
 {id:"feed",label:"Approved original HoopFeed post",points:15,detail:"Once per UTC day"},
 {id:"story",label:"Approved active HoopStory",points:10,detail:"Once per UTC day"},
 {id:"reel",label:"Approved publication-eligible HoopReel",points:25,detail:"Once per UTC day"},
 {id:"arena",label:"Verified Arena check-in",points:50,detail:"Once per UTC day; no self check-ins"},
 {id:"weekly",label:"Five daily check-ins in a volume week",points:100,detail:"Once per week"},
] as const;
export function roleReward(role:string|undefined){
 switch(role){
  case "player":return "Featured player placement and additional highlight exposure";
  case "fan":return "Exclusive fan content and merchandise offers";
  case "coach":return "Coaching spotlight and promotional opportunities";
  case "scout":case "agent":return "Recruiting profile spotlight and promotional credits";
  case "manager":case "club_admin":return "Club spotlight and promotional credits";
  default:return "Seasonal community rewards";
 }
}
export type BadgeId=typeof MILESTONES[number]["id"];
export type StyleId=typeof STYLES[number]["id"];
export type RewardId=BadgeId|StyleId|"protection";
export type Display={badge:BadgeId|null;style:StyleId|null};
export type RewardsState=Display&{
 season:"vol01"; startsOn:string; endsOn:string; today:string; status:"active"|"upcoming"|"archived";
 points:number;earned:number;streak:number;best:number;checkedIn:boolean;
 days:{day:string;protected:boolean}[];weekly:number;unlocks:RewardId[];
 rankOptIn:boolean;rank:number|null;protectionAvailable:boolean;canProtect:boolean;reelRewards:boolean;arenaRewards:boolean;
};
export type RewardAction=
 |{action:"checkin"|"sync"|"protect"|"export";value:null}
 |{action:"redeem";value:"gold-kit"|"protection"}
 |{action:"badge";value:BadgeId|null}
 |{action:"style";value:StyleId|null}
 |{action:"rank";value:"on"|"off"};
const object=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
const badge=(v:unknown):v is BadgeId=>MILESTONES.some(m=>m.id===v);
const style=(v:unknown):v is StyleId=>STYLES.some(s=>s.id===v);
const reward=(v:unknown):v is RewardId=>badge(v)||style(v)||v==="protection";
const integer=(v:unknown,max=1000000):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export const rewardsProfileId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseAction(v:unknown):RewardAction|null{
 const x=object(v);if(!x||Object.keys(x).length!==2)return null;
 const a=x.action,b=x.value;
 if((a==="checkin"||a==="sync"||a==="protect"||a==="export")&&b===null)return {action:a,value:null};
 if(a==="redeem"&&(b==="gold-kit"||b==="protection"))return {action:a,value:b};
 if(a==="badge"&&(b===null||badge(b)))return {action:a,value:b};
 if(a==="style"&&(b===null||style(b)))return {action:a,value:b};
 if(a==="rank"&&(b==="on"||b==="off"))return {action:a,value:b};
 return null;
}
export function parseDisplay(v:unknown):Display|null{
 const x=object(v);
 if(!x||!(x.badge===null||badge(x.badge))||!(x.style===null||style(x.style)))return null;
 return {badge:x.badge,style:x.style};
}
export function parseState(v:unknown):RewardsState|null{
 const x=object(v),display=parseDisplay(v);
 if(!x||!display||x.season!=="vol01"||!date(x.startsOn)||!date(x.endsOn)||!date(x.today)
  ||Date.parse(x.endsOn)-Date.parse(x.startsOn)!==89*86400000
  ||!["active","upcoming","archived"].includes(String(x.status))
  ||!integer(x.points)||!integer(x.earned)||x.points>x.earned
  ||!integer(x.streak,90)||!integer(x.best,90)||x.streak>x.best||!integer(x.weekly,7)
  ||typeof x.checkedIn!=="boolean"||typeof x.rankOptIn!=="boolean"
  ||!(x.rank===null||integer(x.rank,2147483647)&&x.rank>0)||(!x.rankOptIn&&x.rank!==null)
  ||typeof x.protectionAvailable!=="boolean"||typeof x.canProtect!=="boolean"
  ||typeof x.reelRewards!=="boolean"||typeof x.arenaRewards!=="boolean"
  ||!Array.isArray(x.unlocks)||x.unlocks.length>12||!x.unlocks.every(reward)||new Set(x.unlocks).size!==x.unlocks.length
  ||(display.badge!==null&&!x.unlocks.includes(display.badge))||(display.style!==null&&!x.unlocks.includes(display.style))
  ||!Array.isArray(x.days)||x.days.length>7)return null;
 const days=x.days.map(object);
 if(days.some(d=>!d||!date(d.day)||typeof d.protected!=="boolean"))return null;
 const validDays=days as {day:string;protected:boolean}[];
 if(new Set(validDays.map(d=>d.day)).size!==validDays.length||validDays.some(d=>Date.parse(d.day)>Date.parse(x.today as string)||Date.parse(d.day)<Date.parse(x.today as string)-6*86400000))return null;
 return {season:"vol01",startsOn:x.startsOn,endsOn:x.endsOn,today:x.today,status:x.status as RewardsState["status"],
 points:x.points,earned:x.earned,streak:x.streak,best:x.best,checkedIn:x.checkedIn,days:validDays,weekly:x.weekly,unlocks:x.unlocks,
 rankOptIn:x.rankOptIn,rank:x.rank,protectionAvailable:x.protectionAvailable,canProtect:x.canProtect,
 reelRewards:x.reelRewards,arenaRewards:x.arenaRewards,...display};
}
export function weekDays(state:RewardsState){
 return Array.from({length:7},(_,i)=>{
  const day=new Date(Date.parse(state.today)-(6-i)*86400000).toISOString().slice(0,10);
  const record=state.days.find(d=>d.day===day);
  return {day,status:record?(record.protected?"protected":"checked"):"empty"} as const;
 });
}
export function displayLabel(display:Display|null){
 return display?.badge?MILESTONES.find(m=>m.id===display.badge)?.label:null;
}
export function styleColor(display:Display|null){
 return STYLES.find(s=>s.id===display?.style)?.color;
}
