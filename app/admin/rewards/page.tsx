"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { User } from "firebase/auth";
import PricingEditor from "../PricingEditor";
import OwnerAccess, {ownerRequest} from "../OwnerAccess";
import { monthly, plans, type Membership, type Plan } from "@/lib/plans";

type Gift={id:string;plan:Membership;months:number;expires:number;source:string;status:string};
type Account={uid:string;email:string;eligible:boolean;active:boolean;spun:boolean;referrals:number;
  usage:{bonus:number;plan:Plan;remaining:number};codes:Gift[]};
const panel="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 dark:bg-zinc-900 dark:border-zinc-700";
const field="rounded-xl border border-zinc-300 bg-transparent p-3 dark:bg-zinc-900 dark:border-zinc-700";
const button="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer";
type Overview={staging:boolean;readOnly:boolean;active:boolean;paused:boolean;stats:Record<string,number>;
  recent:{ref:string;source:string;plan:Membership;months:number;created:number;status:string}[]};
export default function OwnerPage(){
  return <OwnerAccess>{user=><OwnerTools key={user.uid} user={user}/>}</OwnerAccess>;
}
function OwnerTools({user}:{user:User}){
  const [view,setView]=useState("Overview");
  const [summary,setSummary]=useState<Overview>();
  const [refresh,setRefresh]=useState(0);
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    let active=true;
    ownerRequest(user,{action:"overview"}).then(data=>{if(active)setSummary(data)})
      .catch(()=>{if(active)setNotice("Could not load statistics. Try refreshing.")});
    return ()=>{active=false};
  },[user,refresh]);
  const [email,setEmail]=useState("");
  const [account,setAccount]=useState<Account>();
  const [plan,setPlan]=useState<Membership>("basic");
  const [months,setMonths]=useState(1);
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  async function toggleSpin(){
    if(!summary || busy || !confirm(summary.staging?"Save this draw setting for launch?":summary.paused?"Resume the live draw?":"Pause new spins? Existing winners can still redeem."))return;
    setBusy(true);
    try{
      const result=await ownerRequest(user,{action:"spinSetting",paused:!summary.paused});
      setSummary({...summary,paused:result.paused});
      setNotice(summary.staging?"Draw setting saved for launch.":result.paused?"New spins paused.":"New spins enabled.");
    }catch{setNotice("Could not change the spin setting.")}
    finally{setBusy(false)}
  }
  async function perform(action:"lookup"|"issue"|"revoke",id?:string){
    if(busy)return;
    if(action==="issue" && !confirm("Issue "+months+" month(s) of "+plans[plan].name+" to "+account?.email+"?"))return;
    if(action==="revoke" && !confirm("Revoke unused code ending in reference "+id?.slice(-8)+"?"))return;
    setBusy(true);setNotice("");setCode("");
    try{
      const send=(operation:string)=>ownerRequest(user,{action:operation,email,uid:account?.uid,plan,months,id});
      if(action==="issue")setCode((await send(action)).code);
      if(action==="revoke"){await send(action);setNotice("Code revoked.")}
      setAccount(await send("lookup"));
      if(action!=="lookup")setRefresh(n=>n+1);
    }catch(e){setNotice(e instanceof Error?e.message:"Please try again.")}
    finally{setBusy(false)}
  }
  return <main className="mx-auto max-w-5xl space-y-5 px-5 py-9">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Site management</h1>
        <Link href="/rewards" className="text-sm font-semibold text-blue-600 dark:text-blue-400">View customer rewards ↗</Link>
      </div>
      <nav aria-label="Owner sections" className="flex flex-wrap gap-2">
        {["Overview","Pricing","Customers & codes","Spin & referrals","Plans & shops"].map(tab=>
          <button key={tab} aria-pressed={tab===view} className={tab===view?button:button+" bg-zinc-700"} onClick={()=>{
            if(code && tab!==view && !confirm("Have you saved the code? It will be hidden when you leave."))return;
            setView(tab);setNotice("");if(tab!==view)setCode("");
          }}>{tab}</button>)}
      </nav>
      {summary?.staging && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">Owner controls enabled. Changes save to Firebase. Customers cannot redeem codes or spin yet. Codes expire 90 days after creation.</p>}
      {summary?.readOnly && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Read-only access. You can view activity and look up customers. Reward changes are disabled.</p>}
      {notice && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{notice}</p>}
      <div hidden={view!=="Pricing"}><PricingEditor user={user} visible={view==="Pricing"}/></div>
      {view==="Overview" && <>
        <div className="flex justify-between"><h2 className="text-xl font-semibold">Activity</h2>
          <button className="cursor-pointer font-semibold text-blue-600" onClick={()=>{setNotice("");setRefresh(n=>n+1)}}>Refresh</button></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Object.entries(summary?.stats??{}).map(([label,n])=><div key={label} className={panel}><p className="text-sm">{label}</p><strong className="text-3xl">{n.toLocaleString()}</strong></div>)}
        </div>
        <section className={panel}><h2 className="text-xl font-bold">Recent rewards</h2>
          {summary?.recent.length===0 && <p>No rewards issued yet.</p>}
          {summary?.recent.map(item=><div key={item.ref} className="flex flex-wrap justify-between gap-2 border-t border-zinc-200 pt-3 text-sm"><span>{new Date(item.created).toLocaleDateString()} · {item.source} · {plans[item.plan].name} · {item.months} mo</span><span>Ref {item.ref} · {item.status}</span></div>)}
        </section>
      </>}
      {view==="Spin & referrals" && <>
        <section className={panel}>
          <h2 className="text-xl font-bold">Prize draw · {!summary?.active?"Offline":summary.paused?"Paused":summary.staging?"Ready for launch":"Live"}</h2>
          <p>One verified free account gets one lifetime spin. The server draws independently each time. A winning spin creates a one-month Basic prize with a 90-day claim window.</p>
          <p>{summary?.stats["Spins used"]??0} spins · {summary?.stats["Spin winners"]??0} winners · 1 in 1,000 odds</p>
          <button disabled={!summary?.active||busy} className={button} onClick={toggleSpin}>{summary?.staging?(summary.paused?"Enable at launch":"Pause at launch"):summary?.paused?"Resume spins":"Pause new spins"}</button>
          <p className="text-sm">Pausing stops new draws. Existing codes, invitations and redemptions stay available.</p>
        </section>
        <section className={panel}><h2 className="text-xl font-bold">Referrals</h2><p>Each side earns a bonus link when a verified friend accepts an invitation and creates their first print link. Up to 10 friends qualify per inviter.</p>
        <button className={button} onClick={()=>setView("Customers & codes")}>Check a customer’s balance</button></section>
      </>}
      {view==="Plans & shops" && <section className={panel}>
        <h2 className="text-xl font-bold">Plan allowances</h2>
        {Object.entries(plans).map(([id,p])=><div key={id} className="flex flex-wrap justify-between gap-2 text-sm"><b>{p.name}</b><span>{p.files} documents per link · {p.links} links per {id==="free"?"day":p.days?"pass":"month"}</span></div>)}
        <p>Payment checkout is offline. Edit regional prices in the Pricing tab.</p>
        <div className="flex gap-5 font-semibold text-blue-600 dark:text-blue-400"><Link href="/pricing">View pricing</Link><Link href="/shops">View shop directory ({summary?.stats["Shop listings"]??0})</Link></div>
      </section>}
      {view==="Customers & codes" && <>
      <form className={panel} onSubmit={e=>{e.preventDefault();perform("lookup")}}>
        <label htmlFor="owner-search" className="block font-bold">Find a customer</label>
        <div className="flex flex-wrap gap-3">
          <input id="owner-search" className={field+" min-w-0 flex-1"} type="email" required disabled={busy} placeholder="Registered email" value={email} onChange={e=>{setEmail(e.target.value);setAccount(undefined);setCode("");setNotice("")}}/>
          <button className={button} disabled={busy}>Look up account</button>
        </div>
        {account && <div className="space-y-1 text-sm">
          <p>{account.email} · {plans[account.usage.plan].name} · {account.eligible?"Verified":"Not eligible"}</p>
          <p>{account.usage.remaining} included links left · {account.usage.bonus} bonus links · {account.referrals}/10 referrals · Spin {account.spun?"used":"unused"}</p>
        </div>}
      </form>

      <section className={panel}>
        <h2 className="text-xl font-bold">Issue a quiz prize</h2>
        <p className="text-sm">Only the selected verified free account can use the code. Share privately once redemption opens.</p>
        <div className="flex flex-wrap gap-3">
          <select aria-label="Prize plan" className={field} value={plan} onChange={e=>setPlan(e.target.value as Membership)}>
            {monthly.map(key=><option key={key} value={key}>{plans[key].name}</option>)}
          </select>
          <select aria-label="Prize duration" className={field} value={months} onChange={e=>setMonths(Number(e.target.value))}>
            <option value={1}>One month</option><option value={12}>One year</option>
          </select>
          <button disabled={busy||!account?.eligible||!account.active||account.usage.plan!=="free"||!!code} onClick={()=>perform("issue")} className={button}>Generate code</button>
        </div>
        {account && !account.active && <p>The campaign is paused.</p>}
        {code && <div role="status" className="space-y-2 rounded-xl bg-emerald-100 p-4 text-emerald-950">
          <p>Copy now. This code will only be shown once.</p>
          <code className="block break-all font-bold">{code}</code>
          <button className="cursor-pointer underline" onClick={async()=>{try{await navigator.clipboard.writeText(code);setNotice("Code copied.")}catch{setNotice("Select the code to copy it manually.")}}}>Copy code</button>
        </div>}
      </section>
      <section className={panel}>
        <h2 className="text-xl font-bold">Code history</h2>
        {!account ? <p>Look up an account to see redeemed, available, revoked and expired codes.</p>:!account.codes.length?<p>No codes issued.</p>:account.codes.map(g=>
          <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 text-sm">
            <div><b>{plans[g.plan].name} · {g.months} mo · {g.status}</b>
              <p>{g.source} · Ref {g.id.slice(-8)} · Expiry {new Date(g.expires).toLocaleDateString()}</p></div>
            {!summary?.readOnly && g.status==="Available" && g.source!=="spin" && <button className="cursor-pointer text-red-600" disabled={busy} onClick={()=>perform("revoke",g.id)}>Revoke</button>}
          </div>)}
      </section>
      </>}
    </main>
}
