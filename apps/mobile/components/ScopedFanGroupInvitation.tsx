import {View} from "react-native";
import {AppText as Text} from "./AppText";
import {Button} from "../src/primitives";
import {supabase} from "../src/lib/supabase";
import {useEntryTheme} from "../src/theme";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {firstPartyJsonFetch} from "../src/native/firstPartyJsonFetch";
import {groupCreditCommandsAccepted,type FanPostScope} from "../../../lib/hoopgroups/group-credit-command.mjs";
import {useScopedFanInvitation} from "../../../lib/team-hq/use-scoped-fan-invitation";

export default function ScopedFanGroupInvitation({owner,view}:{owner:string;view:FanPostScope}){
 const theme=useEntryTheme(),active=useActiveScreen();
 const {status,run}=useScopedFanInvitation(supabase,{owner,view,active,accepted:groupCreditCommandsAccepted,request:firstPartyJsonFetch});
 if(!groupCreditCommandsAccepted||!active)return null;
 if(status.kind==="pending")return <View accessibilityLabel="Fan Group collaboration request">
  <Text style={{color:theme.foreground}}>@{status.invite.authorLabel} invited you to collaborate on this post.</Text>
  <Button onPress={()=>void run("accept")}>Accept collaboration</Button>
  <Button secondary onPress={()=>void run("decline")}>Decline</Button>
 </View>;
 return <View>
  {status.kind==="busy"&&<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Checking collaboration…</Text>}
  {status.kind==="empty"&&<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>No pending invitation for this post.</Text>}
  {status.kind==="accepted"&&<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>Collaboration accepted. Refresh the group to see the credit.</Text>}
  {status.kind==="declined"&&<Text accessibilityLiveRegion="polite" style={{color:theme.foreground}}>Collaboration declined.</Text>}
  {status.kind==="error"&&<Text accessibilityRole="alert" style={{color:theme.foreground}}>Could not confirm. Check invitations again before taking another action.</Text>}
  {status.kind!=="accepted"&&status.kind!=="declined"&&<Button secondary disabled={status.kind==="busy"} onPress={()=>void run()}>Check collaboration invitations</Button>}
 </View>;
}
