import {Suspense} from "react";
import {HoopChatDirectSurface} from "../../components/HoopChatDirectMessages";
import type {Metadata} from "next";
import Link from "next/link";
import HoopChatCourtside from "../../components/HoopChatCourtside";

export const metadata:Metadata={
  title:"HoopChat Courtside | HoopCheck",
  description:"Basketball conversations, contact requests and your private HoopChat inbox."
};

export default function MessagesPage(){
  return <main className="page-shell hc-courtside-page hc-unified-community"><div className="page-container">
    <h1 className="hc-courtside-visually-hidden">Messages</h1>
    <Suspense fallback={<p role="status">Opening HoopChat…</p>}><HoopChatDirectSurface legacyChildren={<HoopChatCourtside/>}/></Suspense>
    <div className="hc-courtside-footer"><span>Find your basketball community</span>
      <Link href="/hoopgroups">Open HoopGroups</Link>
      <Link href="/players">Find players</Link>
    </div>
  </div></main>;
}
