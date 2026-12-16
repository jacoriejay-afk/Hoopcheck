import { validScopedMembershipReceipt, type GroupMembership } from "../team-hq/scoped-group-membership.mjs";
const uuid = (v:unknown):v is string => typeof v==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export function scopedFanCommentTarget(group:unknown,post:unknown,comment:unknown) {
  return uuid(group)&&uuid(post)&&uuid(comment)?{group:group.toLowerCase(),post:post.toLowerCase(),comment:comment.toLowerCase()}:null;
}
export function scopedFanCommentUrl(member:GroupMembership,post:string,comment:string) {
  const target=scopedFanCommentTarget(member.groupId,post,comment);
  if(!target||!scopedFanCommentArgs(member))return null;
  const path=member.directory==="women"?"/womens/":"/teams/";
  return `https://hoopcheck.online${path}${member.clubId.toLowerCase()}?fanGroup=${target.group}&fanPost=${target.post}&fanComment=${target.comment}`;
}
export function scopedFanCommentArgs(member:GroupMembership) {
  return (member.directory==="men"||member.directory==="women")&&member.member===true&&validScopedMembershipReceipt(member,member,member.userId)?
    {p_directory:member.directory,p_club:member.clubId,p_group:member.groupId}:null;
}
