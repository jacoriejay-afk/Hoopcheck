import type {FeedCursor} from "./feedClient";
type Lookahead={scope:string;generation:number;attemptedCursor:string|null};
/** At most one fresh read per gesture and keyset cursor; no persistent rows. */
export function feedLookaheadCursor(cursor:FeedCursor):string{
 return JSON.stringify([cursor.created_at,cursor.id]);
}
export function consumeFeedLookahead(
 armed:Lookahead|null,
 current:{scope:string;generation:number;eligible:boolean;cursor:FeedCursor|null;rowCount:number;loading:boolean;error:boolean},
):string|null{
 if(!armed||armed.scope!==current.scope||armed.generation!==current.generation||
  !current.eligible||!current.cursor||current.rowCount===0||current.loading||current.error)return null;
 const key=feedLookaheadCursor(current.cursor);
 return key===armed.attemptedCursor?null:key;
}
