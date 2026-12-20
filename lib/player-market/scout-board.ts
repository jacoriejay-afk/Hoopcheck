import {validMarketId,type MarketPlayer} from "./player-market-client";

type RecruiterScope={owner:string;sessionOwner:string;premium:boolean;recruiter:boolean;online:boolean};
type MessagingControls={basicDmEnabled:boolean;dmRequestsEnabled:boolean};

/** A navigation hint only. HoopChat independently checks its actor, visibility and blocks. */
export function marketRequestEntry(
 scope:RecruiterScope,
 activePlayer:Pick<MarketPlayer,"player_id"|"expires_at">,
 controls:MessagingControls,
 now=Date.now(),
){
 const peer=activePlayer.player_id,expiresAt=Date.parse(activePlayer.expires_at);
 if(!scope.online||!scope.premium||!scope.recruiter||!validMarketId(scope.owner)||scope.owner!==scope.sessionOwner||
   !validMarketId(peer)||peer.toLowerCase()===scope.owner.toLowerCase()||!Number.isFinite(now)||!Number.isFinite(expiresAt)||expiresAt<=now||
   !controls.basicDmEnabled||!controls.dmRequestsEnabled)return null;
 // Profile entry only prepares the target when DM requests are on.
 // Existing chats may open; an unconnected peer must explicitly receive a request.
 return {pathname:"/messages" as const,params:{dm:"1" as const,peer},href:"/messages?dm=1&peer="+peer};
}
