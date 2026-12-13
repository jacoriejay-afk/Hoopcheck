type Decision={code:"spam"|"duplicate"|"rate";message:string};
type Candidate={
 body?:string|null;created_at?:string;post_kind?:string|null;poll_options?:unknown;post_location?:string|null;topic_tag?:string|null;
 game_day_team?:string|null;game_day_opponent?:string|null;game_day_score_for?:number|null;game_day_score_against?:number|null;
 club_id?:string|null;womens_club_id?:string|null;league_id?:string|null;womens_league_id?:string|null;
 image_url?:string|null;image_urls?:unknown;video_url?:string|null;shared_post_id?:string|null;community_visible?:boolean|null;location_country?:string|null;
};
const normalize=(v:unknown)=>typeof v==="string"?v.normalize("NFKC").toLowerCase().replace(/\s+/gu," ").trim():"";
export function screenFeedCaption(text:string):Decision|null{
 const links=(text.match(/https?:\/\/[^\s<>"']+/gi)??[]).map(v=>v.replace(/[.,!?;)]+$/,""));
 const repeated=new Map<string,number>();
 for(const link of links){const key=link.toLowerCase();repeated.set(key,(repeated.get(key)??0)+1);}
 if(links.length>12||[...repeated.values()].some(n=>n>=5))return {code:"spam",message:"Reduce repeated or excessive links before posting."};
 const mentions=text.match(/(?:^|\s)@[a-z0-9_]{2,20}(?![a-z0-9_])/gi)??[];
 if(mentions.length>25)return {code:"spam",message:"Use fewer account mentions before posting."};
 return null;
}
function hasMedia(row:Candidate){return Boolean(row.image_url||row.video_url||row.shared_post_id||(Array.isArray(row.image_urls)&&row.image_urls.length));}
function identity(row:Candidate){
 return JSON.stringify([
 normalize(row.body),row.post_kind??"discussion",Array.isArray(row.poll_options)?row.poll_options.map(normalize):[],
 normalize(row.post_location),normalize(row.topic_tag),normalize(row.game_day_team),normalize(row.game_day_opponent),
 row.game_day_score_for??null,row.game_day_score_against??null,row.club_id??null,row.womens_club_id??null,row.league_id??null,row.womens_league_id??null,
 Boolean(row.community_visible),normalize(row.location_country)
 ]);
}
/** Owner-scoped recent history, not cross-account similarity. Deliberately
 * excludes media and short score updates from duplicate classification.
 * This bounded read is a screening gate, not a transactional rate limiter. */
export function screenRecentFeedPosts(candidate:Candidate,history:readonly Candidate[],now:number):Decision|null{
 if(!Number.isFinite(now))throw Error("Invalid screening time");
 const recent=history.filter(row=>{const time=Date.parse(row.created_at??"");return Number.isFinite(time)&&time<=now&&time>=now-600000;});
 if(recent.length>=24||recent.filter(row=>Date.parse(row.created_at??"")>=now-60000).length>=8)return {code:"rate",message:"You have posted several times recently. Wait briefly before posting again."};
 if(hasMedia(candidate)||normalize(candidate.body).length<24)return null;
 const key=identity(candidate);
 if(recent.some(row=>!hasMedia(row)&&identity(row)===key))return {code:"duplicate",message:"This matches one of your recent posts. Review your feed or update the post before publishing again."};
 return null;
}
