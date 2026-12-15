export const helpAnswers = [
  {id:"account",question:"How do I edit my profile?",answer:"Open Account and choose Edit profile. Update your display name, bio, photo or other permitted details and save. Verified identity changes require support review."},
  {id:"verification",question:"How do I get verified?",answer:"Eligible players and coaches can open the Verification Center to see requirements and submit evidence. A badge is awarded only after the required checks; buying membership does not automatically verify you."},
  {id:"billing",question:"How do I manage my membership?",answer:"Open Membership to view your plan. Manage or restore purchases through the original purchase provider where applicable. Contact support if your access does not match your purchase."},
  {id:"reviews",question:"Who can write or read reviews?",answer:"Review access depends on account type, membership and eligibility. Fans cannot write player reviews. Check the review screen for your current access."},
  {id:"schedule",question:"Where are upcoming games?",answer:"Open Game Schedule or a team or league page for available fixtures. Schedules depend on provider coverage and can change."},
  {id:"safety",question:"How do I report a scam or incorrect information?",answer:"Use Help & Support to submit a private ticket with the relevant details. Never share passwords, payment details, authenticator codes or private documents in a support message."},
  {id:"privacy",question:"How do I manage or delete my data?",answer:"Open Account settings and the Privacy Request Center to see available data export and deletion options."},
] as const;
export function matchingHelpAnswers(query:string) {
  const stop=new Set(["how","what","where","when","why","who","can","could","would","should","the","this","that","with","from","about","have","has","are","was","will","you","your","does","did","get","for","and","please","help","hoopcheck"]);
  const tokenize=(s:string)=>s.toLowerCase().split(/[^a-z0-9]+/).filter(word=>word.length>2&&!stop.has(word));
  const terms=[...new Set(tokenize(query.slice(0,160)))];
  if(!terms.length)return [];
  const aliases:Record<(typeof helpAnswers)[number]["id"],string>={account:"profile photo name avatar bio login switch account",verification:"verify verified verification badge identity passport",billing:"billing subscription premium pro membership payment refund purchase restore cancel",reviews:"review reviews ratings rating write",schedule:"schedule games game fixtures fixture match",safety:"scam fraud report unsafe incorrect correction security",privacy:"privacy data export delete deletion"};
  return helpAnswers.map(item=>{
    const keywords=new Set(tokenize(item.question+" "+aliases[item.id]));
    const body=new Set(tokenize(item.answer));
    return {item,score:terms.reduce((total,word)=>total+(keywords.has(word)?3:body.has(word)?1:0),0)};
  }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(row=>row.item);
}
