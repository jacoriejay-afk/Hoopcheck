const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const PRIVATE_GROUP_NOTICE="private_group_event";
export const PRIVATE_GROUP_NOTICE_TYPE="private_group_message";
export function privateGroupNoticeEvent(input:unknown,thread?:unknown,conversation?:unknown):string|null{
 return thread===undefined&&conversation===undefined&&typeof input==="string"&&uuid.test(input)?input.toLowerCase():null;
}
export function privateGroupNoticeUrl(eventId:unknown){
 const event=privateGroupNoticeEvent(eventId);
 return event?`/messages?groupNotice=${event}`:null;
}
