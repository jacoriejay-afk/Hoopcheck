type CapturePermission={status:string;granted:boolean;canAskAgain:boolean}|null|undefined;

/** A denial is a decision, not permission to show the system prompt again. */
export function capturePermissionAction(permission:CapturePermission):"wait"|"ready"|"request"|"settings"{
  if(!permission)return "wait";
  if(permission.granted)return "ready";
  if(permission.status==="undetermined"&&permission.canAskAgain)return "request";
  return "settings";
}
