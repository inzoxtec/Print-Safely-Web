"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { User } from "firebase/auth";
import "../owner.css";
import {Records,Website} from "../Operations";
import PricingEditor from "../PricingEditor";
import OwnerAccess, {ownerRequest} from "../OwnerAccess";
import { monthly, passes, plans, type PaidPlan, type Plan } from "@/lib/plans";

type Gift={id:string;plan:PaidPlan;months:number;expires:number;source:string;status:string};
type Account={uid:string;email:string;eligible:boolean;active:boolean;spun:boolean;referrals:number;
  usage:{bonus:number;plan:Plan;remaining:number};codes:Gift[]};
const panel="box";
const menu=[
  ["Overview","dashboard-line","Track website activity and manage your most common tasks."],
  ["Customers","group-line","Browse registered accounts or search by exact email in Reward codes."],
  ["Customers & codes","coupon-3-line","Check an account, issue a prize or revoke an unused code."],
  ["Spin & referrals","gift-line","Manage the draw and review referral activity."],
  ["Pricing","price-tag-3-line","Set regional prices, featured plans and worldwide visibility."],
  ["Plan limits","stack-line","Manage file and link allowances for each plan."],
  ["Shops","store-2-line","Control placement in the website directory."],
  ["Website & ads","global-line","Edit homepage announcements and PDF tool advertising."],
  ["Activity","history-line","Review recent changes saved by the owner."],
];
const statIcons=["group","store-2","links","user-shared","refresh","trophy","coupon-3","checkbox-circle"];
const title=(name:string)=>name==="Customers & codes"?"Reward codes":name;

const field="rounded-xl border border-zinc-300 bg-transparent p-3 dark:bg-zinc-900 dark:border-zinc-700";
const button="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer";
type Overview={staging:boolean;readOnly:boolean;active:boolean;paused:boolean;stats:Record<string,number>;
  recent:{ref:string;source:string;plan:PaidPlan;months:number;created:number;status:string}[]};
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
  const [plan,setPlan]=useState<PaidPlan>("basic");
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
  async function perform(action:"lookup"|"issue"|"revoke",id?:string,target=email){
    if(busy)return;
    if(action==="issue" && !confirm("Issue "+(plans[plan].days?plans[plan].name+" pass":months+" month(s) of "+plans[plan].name)+" to "+account?.email+"?"))return;
    if(action==="revoke" && !confirm("Revoke unused code ending in reference "+id?.slice(-8)+"?"))return;
    setBusy(true);setNotice("");setCode("");
    try{
      const send=(operation:string)=>ownerRequest(user,{action:operation,email:target,uid:account?.uid,plan,months:plans[plan].days?0:months,id});
      if(action==="issue")setCode((await send(action)).code);
      if(action==="revoke"){await send(action);setNotice("Code revoked.")}
      setAccount(await send("lookup"));
      if(action!=="lookup")setRefresh(n=>n+1);
    }catch(e){setNotice(e instanceof Error?e.message:"Please try again.")}
    finally{setBusy(false)}
  }
  function navigate(tab:string){
    if(busy||tab===view)return;
    if(code&&!confirm("Have you copied the code? It will be hidden when you leave."))return;
    setView(tab);setNotice("");setCode("");
    window.scrollTo(0,0);
  }
  const current=menu.find(item=>item[0]===view)!;
  const readonly=summary?.readOnly??true;
  return <main className="owner-shell">
    <aside className="side">
      <label className="mobile-menu"><span className="muted">Go to</span>
        <select className="control min-w-0 flex-1 font-semibold" value={view} onChange={e=>navigate(e.target.value)}>
          {menu.map(([tab])=><option key={tab} value={tab}>{title(tab)}</option>)}
        </select>
      </label>
      <nav aria-label="Owner sections">
        {menu.map(([tab,icon],i)=><div key={tab}>
          {[0,1,4,6].includes(i)&&<p className="section-label">{i===0?"Workspace":i===1?"Customers & rewards":i===4?"Plans":"Website"}</p>}
          <button aria-current={view===tab?"page":undefined} onClick={()=>navigate(tab)}><i className={"ri-"+icon}/>{title(tab)}</button>
        </div>)}
      </nav>
      <Link href="/" target="_blank" className="site-link">Open website <i className="ri-arrow-right-up-line"/></Link>
    </aside>
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-3xl font-bold tracking-tight">{title(view)}</h1><p className="muted">{current[2]}</p></div>
        {view==="Overview" && <button className="quiet" onClick={()=>{setNotice("");setRefresh(n=>n+1)}}><i className="ri-refresh-line"/> Refresh data</button>}
      </div>
      {summary?.staging && <div className="mode"><i className="ri-information-line"/> <span><b>Pre-launch</b> · Changes save to Firebase. Checkout, customer spins and redemption are offline.</span></div>}
      {summary?.readOnly && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Read-only access. You can view activity and look up customers. Reward changes are disabled.</p>}
      {notice && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{notice}</p>}
      <div hidden={view!=="Pricing"}><PricingEditor user={user} visible={view==="Pricing"||view==="Plan limits"} limitsOnly={view==="Plan limits"}/></div>
      {view==="Overview" && <>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {!summary&&!notice&&<span role="status">Loading activity…</span>}
          {Object.entries(summary?.stats??{}).map(([label,n],i)=><button key={label} className="metric" onClick={()=>navigate(menu[[1,6,5,3,3,3,2,2][i]][0])}>
            <span className="flex items-center justify-between"><i className={"stat-icon ri-"+statIcons[i]+"-line"}/><i className="ri-arrow-right-up-line opacity-40"/></span>
            <strong>{n.toLocaleString()}</strong><span className="muted">{label}</span>
          </button>)}
        </div>
        <div className="grid items-start gap-5 xl:grid-cols-[1fr_280px]">
        <section className={panel}><h2>Recent rewards</h2>
          {summary?.recent.length===0 && <div className="empty"><i className="ri-coupon-3-line mb-2 block text-3xl"/><b>No rewards issued yet</b><p>New quiz and spin prizes will appear here.</p><button className="primary mt-4" onClick={()=>navigate("Customers & codes")}>Issue a prize</button></div>}
          {summary?.recent.map(item=><div key={item.ref} className="flex flex-wrap justify-between gap-2 border-t border-zinc-200 pt-3 text-sm"><span>{new Date(item.created).toLocaleDateString()} · {item.source} · {plans[item.plan].name} · {item.months?item.months+" mo":"Pass"}</span><span>Ref {item.ref} · {item.status}</span></div>)}
        </section>
        <section className="box"><h2>Quick actions</h2>
          {[[4,"Edit prices"],[1,"Find a customer"],[6,"Manage shops"],[7,"Post an announcement"]].map(([n,label])=><button key={label} className="shortcut" onClick={()=>navigate(menu[Number(n)][0])}><i className={"ri-"+menu[Number(n)][1]}/>{label}<i className="ri-arrow-right-s-line ml-auto"/></button>)}
        </section></div>
      </>}
      {view==="Customers"&&<button className="primary" onClick={()=>navigate("Customers & codes")}><i className="ri-search-line"/> Search all by email</button>}
      {["Customers","Shops","Activity"].includes(view)&&<Records key={view} section={view==="Customers"?"customers":view==="Shops"?"shops":"history"} user={user} locked={readonly} choose={address=>{
        if(busy)return;
        navigate("Customers & codes");setAccount(undefined);setEmail(address);perform("lookup",undefined,address);
      }}/>}
      <div hidden={view!=="Website & ads"}><Website user={user}/></div>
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

      {view==="Customers & codes" && <>
      <form className={panel} onSubmit={e=>{e.preventDefault();perform("lookup")}}>
        <label htmlFor="owner-search" className="block font-bold">Find a customer</label>
        <div className="flex flex-wrap gap-3">
          <input id="owner-search" className={field+" min-w-0 flex-1"} type="email" required disabled={busy||!!code} placeholder="Registered email" value={email} onChange={e=>{setEmail(e.target.value);setAccount(undefined);setCode("");setNotice("")}}/>
          <button className={button} disabled={busy||!!code}>Look up account</button>
        </div>
        {account && <div className="space-y-1 text-sm">
          <p>{account.email} · {plans[account.usage.plan].name} · {account.eligible?"Verified":"Not eligible"}</p>
          <p>{account.usage.remaining} included links left · {account.usage.bonus} bonus links · {account.referrals}/10 referrals · Spin {account.spun?"used":"unused"}</p>
        </div>}
      </form>

      <section className={panel}>
        <h2 className="text-xl font-bold">Issue a quiz prize</h2>
        <p className="text-sm">Codes expire after 90 days. Only the selected verified free account can use the code. Share privately once redemption opens.</p>
        <div className="flex flex-wrap gap-3">
          <select aria-label="Prize plan" className={field} value={plan} onChange={e=>setPlan(e.target.value as PaidPlan)}>
            {[...passes,...monthly].map(key=><option key={key} value={key}>{plans[key].name}</option>)}
          </select>
          {plans[plan].days ? <span className="self-center text-sm">{plans[plan].days*24} hours from activation</span> : <select aria-label="Prize duration" className={field} value={months} onChange={e=>setMonths(Number(e.target.value))}>
            <option value={1}>One month</option><option value={12}>One year</option>
          </select>}
          <button disabled={busy||!account?.eligible||!account.active||account.usage.plan!=="free"||!!code} onClick={()=>perform("issue")} className={button}>Generate code</button>
        </div>
        {account && !account.active && <p>The campaign is paused.</p>}
        {code && <div role="status" className="space-y-2 rounded-xl bg-emerald-100 p-4 text-emerald-950">
          <p>Copy now. This code will only be shown once.</p>
          <code className="block break-all font-bold">{code}</code>
          <button className="cursor-pointer underline" onClick={async()=>{try{await navigator.clipboard.writeText(code);setNotice("Code copied.")}catch{setNotice("Select the code to copy it manually.")}}}>Copy code</button>
          <button className="ml-4 cursor-pointer font-semibold" onClick={()=>{if(confirm("Hide this code permanently? Make sure you saved it."))setCode("")}}>Done</button>
        </div>}
      </section>
      <section className={panel}>
        <h2 className="text-xl font-bold">Code history</h2>
        {!account ? <p>Look up an account to see redeemed, available, revoked and expired codes.</p>:!account.codes.length?<p>No codes issued.</p>:account.codes.map(g=>
          <div key={g.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 text-sm">
            <div><b>{plans[g.plan].name} · {g.months?g.months+" mo":"Pass"} · {g.status}</b>
              <p>{g.source} · Ref {g.id.slice(-8)} · Expiry {new Date(g.expires).toLocaleDateString()}</p></div>
            {!summary?.readOnly && g.status==="Available" && g.source!=="spin" && <button className="cursor-pointer text-red-600" disabled={busy||!!code} onClick={()=>perform("revoke",g.id)}>Revoke</button>}
          </div>)}
      </section>
      </>}
    </div>
    </main>
}
