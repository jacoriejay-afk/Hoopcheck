// Temporary public launch hold until fixture coverage and publication rights
// are verified. This is presentation, not a membership entitlement or a data
// migration. Club intake, retention, and private operations remain independent.
export const gameSchedulePublished: boolean = false;

export function showPublicScheduleLink(href:string):boolean{
  if(gameSchedulePublished)return true;
  const path=href.split(/[?#]/,1)[0];
  return !/^\/(?:live-games|fan-live)(?:\/|$)/.test(path);
}
