import { countLabel } from "../src/native/countCopy.ts";
import {memo, type ReactNode} from "react";
import {View} from "react-native";
import {marketInitials} from "../../../lib/player-market/market-presentation";
import type {MarketPlayer} from "../../../lib/player-market/player-market-client";
import type {MarketIdentity} from "../../../lib/player-market/use-market-player-identity";
import {countryFlag} from "../src/countryFlag";
import {useEntryTheme} from "../src/theme";
import {AppText as Text} from "./AppText";
import {BrandHeading} from "./BrandHeading";
import {ProfileAvatar} from "./ProfileAvatar";

type Props={player:MarketPlayer;identity?:MarketIdentity;children:ReactNode};

/** Presentation only. The signed Market result and its approved identity
 * projection are the only data sources; never reach into private profiles. */
export const MarketPlayerTradingCard=memo(function MarketPlayerTradingCard({player,identity,children}:Props){
 const t=useEntryTheme();
 const name=player.display_name?.trim()||player.username?.trim()||"Player";
 const country=identity?.country;
 const position=player.position?.trim();
 const years=typeof player.years_pro==="number"&&Number.isFinite(player.years_pro)&&player.years_pro>=0?player.years_pro:null;
 return <View style={{backgroundColor:t.surface,borderRadius:t.radius.card,borderWidth:1,borderColor:t.border,overflow:"hidden"}}>
  <View style={{backgroundColor:t.entityHero.background,padding:16,gap:12}}>
   <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:"absolute",end:-45,top:-66,width:260,height:260,borderRadius:130,borderWidth:1,borderColor:t.accentSoft,opacity:.2}} />
   <Text style={{color:t.accentSoft,fontSize:11,fontWeight:"800",letterSpacing:1.5}}>PLAYER MARKET · OPEN TO OFFERS</Text>
   <View style={{alignItems:"center",paddingVertical:6}}>
    {identity?.avatar?<ProfileAvatar url={identity.avatar} name={name} size={144}/>:<View accessibilityLabel="Player photo unavailable" accessible style={{width:144,height:144,alignItems:"center",justifyContent:"center",borderRadius:72,borderWidth:1,borderColor:t.border,backgroundColor:t.surface}}>
     <Text allowFontScaling={false} style={{...t.type.display,color:t.accentText,fontSize:44}}>{marketInitials(name,"PL")}</Text>
    </View>}
   </View>
   <BrandHeading accessibilityRole="header" size="page" tone={t.entityHero.ink}>{name}</BrandHeading>
   {country?<Text style={{...t.type.body,color:t.entityHero.muted}}>{[countryFlag(country),country].filter(Boolean).join(" ")}</Text>:null}
  </View>
  <View style={{padding:16,gap:10,borderTopWidth:2,borderTopColor:t.button}}>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
    {position?<Text style={{color:t.accentText,backgroundColor:t.accentSurface,borderRadius:8,paddingVertical:4,paddingHorizontal:8,fontWeight:"700"}}>{position}</Text>:null}
    {years!==null?<Text style={{color:t.foreground,backgroundColor:t.chip,borderRadius:8,paddingVertical:4,paddingHorizontal:8}}>{years} {countLabel(years,"year pro","years pro")}</Text>:null}
   </View>
   <Text style={{color:t.muted}}>{player.available_from?"Available from "+player.available_from+" · Self-reported":"Self-reported availability"}</Text>
   {children}
  </View>
 </View>;
});

