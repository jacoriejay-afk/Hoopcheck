"use client";
import {useState} from "react";
import Link from "next/link";
import {useLanguage} from "./LanguageProvider";
import {localizedHelp,localizedHelpMatches} from "../lib/mobile-copy/hoopcheck-help";
export default function HoopHelp(){
 const [query,setQuery]=useState(""),[submitted,setSubmitted]=useState("");
 const {language}=useLanguage();
 const help=localizedHelp(language),answers=localizedHelpMatches(submitted,language);
 return <section className="dashboard-card" aria-labelledby="hoopbot-title" style={{marginTop:18,display:"grid",gap:16}}>
  <div><p className="eyebrow">{help.heading}</p><h2 id="hoopbot-title">HoopBot</h2><p className="muted">{help.description}</p></div>
  <form onSubmit={e=>{e.preventDefault();setSubmitted(query.trim());}} className="signup-form"><label htmlFor="hoopbot-query">{help.ask}</label><input id="hoopbot-query" maxLength={160} value={query} onChange={e=>setQuery(e.target.value)} placeholder={help.placeholder}/><button className="btn" disabled={!query.trim()} type="submit">{help.ask}</button></form>
  <div role="status">{submitted?(answers.length?answers.map(a=><article key={a.id} style={{marginBottom:12}}><strong>{a.question}</strong><p>{a.answer}</p></article>):<p>{help.noMatch}</p>):null}</div>
  <h2>{help.faq}</h2>{help.articles.map(a=><details key={a.id} style={{padding:"12px 0",borderBottom:"1px solid var(--hc-border, #8885)"}}><summary style={{cursor:"pointer",fontWeight:700}}>{a.question}</summary><p>{a.answer}</p></details>)}
  <Link href="/about">{help.official}</Link>
 </section>;
}
