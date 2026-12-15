"use client";
import {useState} from "react";
import Link from "next/link";
import {helpAnswers,matchingHelpAnswers} from "../lib/mobile-copy/hoopcheck-help";
export default function HoopHelp(){
 const [query,setQuery]=useState(""),[submitted,setSubmitted]=useState("");
 const answers=matchingHelpAnswers(submitted);
 return <section className="dashboard-card" aria-labelledby="hoopbot-title" style={{marginTop:18,display:"grid",gap:16}}>
  <div><p className="eyebrow">HOOPCHECK HELP CENTER</p><h2 id="hoopbot-title">HoopBot</h2><p className="muted">Guided support · answers from the HoopCheck help library. No access to your private account.</p></div>
  <form onSubmit={e=>{e.preventDefault();setSubmitted(query.trim());}} className="signup-form"><label htmlFor="hoopbot-query">Ask about HoopCheck</label><input id="hoopbot-query" maxLength={160} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Membership, verification, reviews…"/><button className="btn" disabled={!query.trim()} type="submit">Ask HoopBot</button></form>
  <div role="status">{submitted?(answers.length?answers.map(a=><article key={a.id} style={{marginBottom:12}}><strong>{a.question}</strong><p>{a.answer}</p></article>):<p>No matching help article. Use the private support ticket below.</p>):null}</div>
  <h2>Frequently asked questions</h2>{helpAnswers.map(a=><details key={a.id} style={{padding:"12px 0",borderBottom:"1px solid var(--hc-border, #8885)"}}><summary style={{cursor:"pointer",fontWeight:700}}>{a.question}</summary><p>{a.answer}</p></details>)}
  <Link href="/about">Official HoopCheck page</Link>
 </section>;
}
