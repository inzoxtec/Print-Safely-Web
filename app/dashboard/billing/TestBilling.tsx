"use client";
import {useEffect,useState} from "react";
import type {User} from "firebase/auth";
import {plans,type PaidPlan} from "@/lib/plans";
import {checkoutRequest} from "@/lib/checkout-client";

type Summary={subscriptionId?:string;status:string;plan?:PaidPlan;amount:number;months:number;end?:number};
type Payment={id:string;reference:string;plan:PaidPlan;amount:number;currency:string;at:number;months:number;cycle:boolean};
const price=(value:number,currency="INR")=>new Intl.NumberFormat("en-IN",{style:"currency",currency}).format(value/100);
const panel="rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-200/25 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none";
const muted="text-slate-500 dark:text-zinc-400";
const action="cursor-pointer text-sm font-semibold text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400";
const copyStatus:Record<string,string>={created:"Awaiting approval",authenticated:"Authorized",active:"Active",cancelled:"Cancelled",halted:"On hold",paused:"Paused",pending:"Payment pending",expired:"Expired",completed:"Completed"};

export default function TestBilling({user,history,showAll}:{user:User;history:boolean;showAll:()=>void}){
  const [detail,setDetail]=useState<Summary>();
  const [payments,setPayments]=useState<Payment[]>();
  const [notice,setNotice]=useState("");
  const [loadError,setLoadError]=useState("");
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);
  const [query,setQuery]=useState("");
  const [confirm,setConfirm]=useState(false);
  useEffect(()=>{
    let active=true;
    async function load(){
      setBusy(true);
      setLoadError("");
      try{
        const data=await checkoutRequest(user,{action:"subscription"});
        if(!active)return;
        setDetail(data);
        if(data.subscriptionId)window.dispatchEvent(new Event("membership-changed"));
      }catch{if(active)setLoadError("Could not refresh subscription status.")}
      if(!active)return;
      try{
        const result=await checkoutRequest(user,{action:"history"});
        if(active)setPayments(result.payments);
      }catch{if(active)setLoadError("Payment history is temporarily unavailable.")}
      finally{if(active)setBusy(false)}
    }
    void load();
    return ()=>{active=false};
  },[user,reload]);
  async function cancel(){
    if(busy || !detail?.subscriptionId)return;
    setBusy(true);setNotice("");
    try{
      const data=await checkoutRequest(user,{action:"cancelSubscription",subscriptionId:detail.subscriptionId});
      setDetail(data);
      setNotice("Automatic renewal stopped. Your paid period is unchanged.");
      window.dispatchEvent(new Event("membership-changed"));
    }catch{setNotice("Could not confirm cancellation. Refresh your status before retrying.")}
    finally{setBusy(false);setConfirm(false)}
  }
  const active=detail?.subscriptionId && !["completed","cancelled","expired","superseded"].includes(detail.status);
  const rows=history?payments?.filter(p=>(plans[p.plan].name+" "+p.id+" "+p.reference).toLowerCase().includes(query.trim().toLowerCase())):payments?.slice(0,3);
  return <>
    {!history && detail?.plan && <section className={panel+" flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6"}>
      <div><h2 className="font-bold">Automatic renewal</h2><p className={"mt-1 text-sm "+muted}>{plans[detail.plan].name} · {price(detail.amount)} per {detail.months===12?"year":"month"} · {copyStatus[detail.status]??detail.status}</p></div>
      {active && !confirm && <button disabled={busy} className={action} onClick={()=>setConfirm(true)}>Manage renewal</button>}
      {confirm && <div className="w-full space-y-3 border-t border-slate-200 pt-4 text-sm dark:border-zinc-700">
        <p>Stop future charges? Access continues until the current paid period ends.</p>
        <button disabled={busy} onClick={cancel} className="mr-4 cursor-pointer rounded-lg bg-red-600 px-4 py-2 font-semibold text-white">Stop renewal</button>
        <button disabled={busy} className={action} onClick={()=>setConfirm(false)}>Keep subscription</button>
      </div>}
      {notice && <p role="status" className="w-full text-sm">{notice}</p>}
    </section>}
    <section className={panel+" overflow-hidden"}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-6">
        <div><h2 className="text-lg font-bold">{history?"Payment history":"Recent payments"}</h2>
          <p className={"text-xs "+muted}>{history?"Latest 50 verified payments":"Razorpay test payments"} · No real charges</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-4">
          {history?<input type="search" aria-label="Search payments" placeholder="Search plan or payment ID" className="max-w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-zinc-700" value={query} onChange={e=>setQuery(e.target.value)}/>:<button className={action} onClick={showAll}>View history <i className="ri-arrow-right-line"/></button>}
          <button className="grid size-9 cursor-pointer place-items-center rounded-xl border border-slate-200 hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800" disabled={busy} aria-label="Refresh billing" title="Refresh billing" onClick={()=>{setReload(v=>v+1);window.dispatchEvent(new Event("membership-changed"))}}><i className={"ri-refresh-line "+(busy?"animate-spin":"")}/></button>
        </div>
      </div>
      {loadError && <p role="alert" className="px-6 pb-4 text-sm text-red-600">{loadError}</p>}
      {rows?.length?<div>
        <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_24px] gap-4 bg-slate-50 px-6 py-3 text-xs font-semibold text-slate-500 lg:grid dark:bg-zinc-800 dark:text-zinc-300">
          <span>Plan</span><span>Payment date</span><span>Status</span><span className="text-right">Amount</span><span/>
        </div>
        {rows.map(p=><details key={p.id} className="group border-t border-slate-100 dark:border-zinc-800">
          <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto_18px] items-center gap-x-3 gap-y-1 p-5 text-sm hover:bg-slate-50 lg:grid-cols-[1.4fr_1fr_1fr_1fr_24px] lg:gap-4 sm:px-6 dark:hover:bg-zinc-800/60">
            <span className="flex items-center gap-3 font-semibold"><i className={"hidden size-10 place-items-center rounded-xl bg-blue-50 text-lg text-blue-600 sm:grid dark:bg-blue-950 dark:text-blue-300 "+(p.cycle?"ri-repeat-line":"ri-flashlight-line")}/>{plans[p.plan].name}{p.cycle?p.months===12?" yearly":" monthly":" pass"}</span>
            <span className={"row-start-2 text-xs lg:row-start-auto lg:text-sm "+muted}>{new Date(p.at).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"})}</span>
            <span className="col-start-2 row-start-2 justify-self-end rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 lg:col-auto lg:row-auto lg:justify-self-start dark:bg-emerald-950 dark:text-emerald-300"><i className="ri-checkbox-circle-fill mr-1"/>Paid</span>
            <strong className="col-start-2 row-start-1 text-right tabular-nums lg:col-auto lg:row-auto">{price(p.amount,p.currency)}</strong>
            <i className="ri-arrow-down-s-line col-start-3 row-span-2 row-start-1 text-lg text-slate-400 transition group-open:rotate-180 lg:col-auto lg:row-auto"/>
          </summary>
          <dl className="grid gap-4 bg-slate-50 px-6 py-5 text-sm sm:grid-cols-3 dark:bg-zinc-800">
            {[["Payment ID",p.id],[p.cycle?"Subscription ID":"Order ID",p.reference],["Type",p.cycle?"Recurring payment":"One-time payment"]].map(([name,value])=><div key={name}><dt className={"mb-1 text-xs "+muted}>{name}</dt><dd className="select-all break-all font-medium">{value}</dd></div>)}
          </dl>
        </details>)}
      </div>:<div className={"border-t border-slate-100 p-7 text-center text-sm dark:border-zinc-800 "+muted}>
        <i className="ri-receipt-line mb-2 block text-2xl"/>{busy?"Loading payments…":loadError?"Refresh to retry.":history&&query?"No matching payments.":"Your verified payments will appear here."}
      </div>}
    </section>
  </>;
}
