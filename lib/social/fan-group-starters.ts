// Plain draft starters only. A starter can neither submit nor replace an
// existing draft. Both clients still use the group's real posting checks.
export const fanGroupStarters=[
 {id:"game",label:"Game night",draft:"Game night: What matchup or moment are you watching?"},
 {id:"club",label:"Club updates",draft:"Club update: What should supporters know this week?"},
 {id:"traditions",label:"Fan traditions",draft:"Fan traditions: What makes supporting this team special to you?"},
] as const;
export type FanGroupStarter=typeof fanGroupStarters[number]["id"];
export function fanGroupStarterDraft(current:string,id:FanGroupStarter){
 return current.trim()?current:fanGroupStarters.find(item=>item.id===id)?.draft??current;
}
