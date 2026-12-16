const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function clubCommentTarget(post: unknown, comment: unknown) {
  return typeof post === "string" && typeof comment === "string" && uuid.test(post) && uuid.test(comment)
    ? {post:post.toLowerCase(),comment:comment.toLowerCase()} : null;
}
export function clubCommentUrl(team:string, post:string, comment:string) {
  const target=clubCommentTarget(post,comment);
  return uuid.test(team)&&target ? `https://hoopcheck.online/team-hub/groups/${team.toLowerCase()}?post=${target.post}&comment=${target.comment}` : null;
}
export function exactClubComment(data:unknown,post:string,comment:string) {
  const rows=Array.isArray(data)?data:[];
  if(rows.length!==1)return null;
  const row=rows[0];
  return row?.id===comment&&row?.post_id===post&&typeof row.body==="string" ? row as {id:string;post_id:string;body:string} : null;
}
