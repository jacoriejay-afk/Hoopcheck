import type {ReactNode} from "react";
import type {MarketPlayer} from "../lib/player-market-client";
import type {MarketIdentity} from "../lib/player-market/use-market-player-identity";
import {marketInitials} from "../lib/player-market/market-presentation";
import {countryFlag} from "../lib/countryFlag";
import ProfileAvatar from "./ProfileAvatar";
import styles from "./MarketPlayerTradingCard.module.css";

export default function MarketPlayerTradingCard({player,identity,children}:{player:MarketPlayer;identity?:MarketIdentity;children:ReactNode}){
 const name=player.display_name?.trim()||player.username?.trim()||"Player";
 const position=player.position?.trim();
 const years=typeof player.years_pro==="number"&&Number.isFinite(player.years_pro)&&player.years_pro>=0?player.years_pro:null;
 return <article className={styles.card}>
  <header className={styles.hero}>
   <span className={styles.status}>Open to offers</span>
   {identity?.avatar?<ProfileAvatar name={name} src={identity.avatar} size={144} className={styles.portrait}/>:<span className={styles.monogram} aria-hidden="true">{marketInitials(name,"PL")}</span>}
   <h2>{name}</h2>
   {identity?.country?<p>{[countryFlag(identity.country),identity.country].filter(Boolean).join(" ")}</p>:null}
  </header>
  <div className={styles.facts}>
   {position||years!==null?<dl>{position?<div><dt>Position</dt><dd>{position}</dd></div>:null}{years!==null?<div><dt>Pro experience</dt><dd>{years} {years===1?"year":"years"}</dd></div>:null}</dl>:null}
   <p>{player.available_from?<><time dateTime={player.available_from}>{player.available_from}</time> · </>:null}Self-reported availability</p>
   <div className={styles.actions}>{children}</div>
  </div>
 </article>;
}
