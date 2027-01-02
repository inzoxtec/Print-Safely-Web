"use client";
import {useEffect,useState} from "react";
import type {User} from "firebase/auth";
import {ownerRequest} from "./OwnerAccess";
import {placements,type Placement,type SiteControls} from "@/lib/site-controls";

type Shop={name:string;city:string;id:string;placement:Placement;sponsored:boolean};
type Customer={email:string;verified:boolean;disabled:boolean;created:string};
type Result={cursor?:string;customers?:Customer[];shops?:Shop[];events?:{label:string;at:number}[]};
type Section="customers"|"shops"|"history";
type Props={user:User;section:Section;locked:boolean;choose:(email:string)=>void};
export function Records({user,section,locked,choose}:Props){
  const [data,setData]=useState<Result>();
  const [pages,setPages]=useState<string[]>([]);
  const [query,setQuery]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    ownerRequest(user,{action:section,cursor:pages.at(-1)}).then(r=>{
      if(active){setData(r);setError("")}
    }).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[user,section,pages,retry]);
  async function change(shop:Shop,placement:Placement){
    if(busy||locked||!confirm("Change "+shop.name+" to "+placement+" in the website directory?"))return;
    setBusy(true);setError("");
    try{
      await ownerRequest(user,{action:"placement",id:shop.id,previous:shop.placement,placement});
      setData(d=>({...d,shops:d?.shops?.map(s=>s.id===shop.id?{...s,placement}:s)}));
    }catch(e){setError(e instanceof Error?e.message:"Could not change listing.")}
    finally{setBusy(false)}
  }
  const matches=(s:string)=>s.toLowerCase().includes(query.trim().toLowerCase());
  const customers=data?.customers?.filter(c=>matches(c.email));
  const shops=data?.shops?.filter(s=>matches(s.name+" "+s.city));
  return <section className="box">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2>{{customers:"Registered accounts",shops:"Shop directory",history:"Latest 30 changes"}[section]}</h2>
      <button disabled={busy} className="quiet" onClick={()=>{setData(undefined);setError("");setRetry(n=>n+1)}}><i className="ri-refresh-line"/> Refresh</button>
    </div>
    {section==="shops" && <p className="muted">Changes apply to the website directory only. Hidden listings still have a direct link. Default follows the shop record.</p>}
    {section!=="history" && <input className="control w-full" placeholder="Filter this page" aria-label="Filter this page" value={query} onChange={e=>setQuery(e.target.value)}/>}
    {error && <p role="alert" className="text-red-600">{error}</p>}
    {!data&&!error&&<p role="status">Loading records…</p>}
    {customers?.map((c,i)=><div className="record" key={i}>
      <div className="min-w-0 break-all"><b>{c.email||"No sign-in email"}</b><p className="muted">{c.disabled?"Disabled":c.verified?"Verified":"Unverified"} · Joined {new Date(c.created).toLocaleDateString()}</p></div>
      <button className="quiet" disabled={!c.email} onClick={()=>choose(c.email)}>View account <i className="ri-arrow-right-line"/></button>
    </div>)}
    {shops?.map(s=><div className="record" key={s.id}>
      <div><b>{s.name}</b><p className="muted">{s.city} · Default {s.sponsored?"sponsored":"standard"}</p></div>
      <select className="control" disabled={locked||busy} aria-label={"Placement for "+s.name} value={s.placement} onChange={e=>change(s,e.target.value as Placement)}>
        {placements.map(p=><option key={p}>{p}</option>)}
      </select>
    </div>)}
    {data?.events?.map((event,i)=><div key={i} className="record"><b>{event.label}</b><time className="muted">{new Date(event.at).toLocaleString()}</time></div>)}
    {(customers?.length===0||shops?.length===0||data?.events?.length===0)&&<p className="empty">{query?"No matches on this page.":"No records yet."}</p>}
    {section!=="history"&&<div className="flex items-center justify-between">
      <button className="quiet" disabled={busy||!pages.length} onClick={()=>{setData(undefined);setQuery("");setPages(p=>p.slice(0,-1))}}>Previous</button>
      <span className="muted">Page {pages.length+1}</span>
      <button className="quiet" disabled={busy||!data?.cursor} onClick={()=>{if(data?.cursor){setData(undefined);setQuery("");setPages([...pages,data.cursor])}}}>Next</button>
    </div>}
  </section>
}

export function Website({user}:{user:User}){
  const [site,setSite]=useState<SiteControls>();
  const [draft,setDraft]=useState<SiteControls>();
  const [locked,setLocked]=useState(true);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    ownerRequest(user,{action:"site"}).then(r=>{
      if(active){setSite(r.site);setDraft(r.site);setLocked(r.readOnly)}
    }).catch(e=>{if(active)setNotice(e.message)});
    return ()=>{active=false};
  },[user]);
  if(!draft||!site)return <p>{notice||"Loading settings…"}</p>;
  async function save(){
    if(locked||busy||!confirm("Publish these website settings to Firebase?"))return;
    setBusy(true);
    try{
      const r=await ownerRequest(user,{action:"saveSite",site:draft});
      setDraft(r.site);setSite(r.site);setNotice("Saved. Changes apply on the next page load.");
    }catch(e){setNotice(e instanceof Error?e.message:"Unable to save.")}
    finally{setBusy(false)}
  }
  return <section className="box">
    <h2>Homepage announcement</h2>
    <label className="muted" htmlFor="announcement">Show a message below the homepage header. Leave blank to remove it.</label>
    <textarea id="announcement" className="control w-full" disabled={locked||busy} rows={3} maxLength={160} value={draft.announcement} onChange={e=>{setNotice("");setDraft({...draft,announcement:e.target.value})}}/>
    {draft.announcement&&<div className="break-words rounded-lg bg-blue-700 p-3 text-center text-white">{draft.announcement}</div>}
    <div className="record">
      <div><h2>PDF tool ads</h2><p className="muted">Free users only. AdSense runs on the same page as the file tools. Review privacy and consent before enabling ads. Reload open tool pages after pausing.</p></div>
      <button type="button" role="switch" aria-checked={draft.ads} aria-label="PDF tool ad placement" className={draft.ads?"primary":"quiet"} disabled={locked||busy} onClick={()=>{setNotice("");setDraft({...draft,ads:!draft.ads})}}>{draft.ads?"Placement on":"Paused"}</button>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <button className="primary" disabled={locked||busy||JSON.stringify(site)===JSON.stringify(draft)} onClick={save}>{busy?"Saving…":"Save changes"}</button>
      <button className="quiet" disabled={busy} onClick={()=>{setDraft(site);setNotice("")}}>Discard</button>
      <span role="status">{notice}</span>
    </div>
  </section>
}
