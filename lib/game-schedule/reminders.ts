/** Unknown and truncated reads must not masquerade as an empty reminder list. */
export function verifiedReminderIds(
  result: {data: readonly {game_id:string}[]|null;count:number|null;error:unknown},
): string[]|null {
  const {data,count,error}=result;
  if(error||!Array.isArray(data)||count!==data.length)return null;
  return data.map(row=>row.game_id);
}
