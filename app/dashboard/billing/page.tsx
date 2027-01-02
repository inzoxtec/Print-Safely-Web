"use client";

import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {useAuth} from "@/context/AuthContext";
import {plans} from "@/lib/plans";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";
import TestBilling from "./TestBilling";

const demo=process.env.NODE_ENV==="development" && process.env.NEXT_PUBLIC_FIREBASE_EMULATORS==="true";
const panel="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-200/25 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none";
function date(ms:number){
  return new Date(ms).toLocaleString(undefined,{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"});
}

function PlanArt(){
  return <svg aria-hidden="true" viewBox="0 0 250 230" className="pointer-events-none absolute -right-7 -top-3 w-44 opacity-40 sm:right-1 sm:w-56 sm:opacity-95 lg:-right-6 lg:w-44 xl:right-1 xl:w-56">
    <defs>
      <linearGradient id="sheet" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#78e6ff"/><stop offset=".55" stopColor="#638aff"/><stop offset="1" stopColor="#9a72ff"/></linearGradient>
      <linearGradient id="surface" x1="0" y1="0" x2="0" y2="1"><stop stopColor="white"/><stop offset="1" stopColor="#aecfff"/></linearGradient>
    </defs>
    {[68,88,108,128].map(r=><circle key={r} cx="139" cy="110" r={r} fill="none" stroke="#b9d6ff" opacity=".14"/>)}
    <g transform="translate(137 92) rotate(-12)">
      {[42,22,2].map((y,i)=><g key={y} transform={"translate(0 "+y+")"}>
        <path d="M-74 0v7q0 4 6 8l61 33q7 4 14 0l61-33q6-4 6-8V0" fill={i===2?"#82abff":"#4868ed"} opacity={i===2?1:.65}/>
        <path d="M-68-7 -7-40q7-4 14 0L68-7q12 7 0 14L7 40q-7 4-14 0L-68 7q-12-7 0-14Z" fill={i===2?"url(#surface)":"url(#sheet)"} stroke="#b4dcff"/>
      </g>)}
      <g transform="matrix(1 .54 -1 .54 0 0)" stroke="#305ee6" strokeWidth="6" fill="none" strokeLinecap="round">
        <path d="M-3 -5h-9a10 10 0 1 0 0 20h9M3 -5h9a10 10 0 1 1 0 20H3M-9 5H9"/>
      </g>
    </g>
  </svg>;
}

export default function BillingPage(){
  const {user,usage,planUnavailable,loading,isPremium}=useAuth();
  const router=useRouter();
  const [collapsed,collapse]=useState(false);
  const [open,setOpen]=useState(false);
  const [history,setHistory]=useState(false);
  useEffect(()=>{if(!loading&&!user)router.replace("/login?redirectTo=/dashboard/billing")},[loading,user,router]);
  if(!user)return null;
  const plan=plans[usage.plan],pass=!!plan.days;
  const ratio=Math.min(1,usage.used/Math.max(1,usage.links));
  return <div className="flex min-h-dvh bg-[#f5f7fb] text-slate-950 dark:bg-zinc-950 dark:text-white">
    <Sidebar userEmail={user.email} isCollapsed={collapsed} setIsCollapsed={collapse} isOpen={open} onClose={()=>setOpen(false)}/>
    <div className="min-w-0 flex-1">
      <Header title="Plan & billing" onMenuClick={()=>setOpen(true)}/>
      <main className="mx-auto max-w-[1300px] space-y-6 px-4 py-6 sm:px-7 lg:pt-8 xl:px-10 pb-20">
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Plan &amp; billing</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">Manage your access, track usage and review payments.</p></div>
          {demo&&<span className="max-sm:absolute max-sm:right-0 max-sm:top-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"><i className="ri-flask-line mr-1"/>Test mode</span>}
        </div>
        <nav aria-label="Billing views" className="flex gap-6 border-b border-slate-200 dark:border-zinc-800">
          {["Overview","Payment history"].map((label,i)=><button key={label} onClick={()=>setHistory(!!i)} aria-pressed={history===!!i}
            className={"-mb-px cursor-pointer border-b-2 pb-3 text-sm font-semibold "+(history===!!i?"border-blue-600 text-blue-600 dark:text-blue-400":"border-transparent text-slate-500 dark:text-zinc-400")}>{label}</button>)}
        </nav>
        {!history && (planUnavailable?<p className={panel} role="alert">Plan details are temporarily unavailable. Refresh to try again.</p>:
          <div className="grid gap-5 lg:grid-cols-[1.22fr_1fr]">
            <section className="relative isolate flex flex-col justify-between gap-6 overflow-hidden rounded-2xl bg-linear-to-br from-[#111d42] via-[#18388b] to-[#305fea] p-6 text-white shadow-sm sm:p-7">
              <PlanArt/>
              <div className="relative space-y-3">
                <div className="flex items-center gap-3 text-xs font-medium text-blue-100">Current plan
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-300/15 px-2.5 py-1 text-emerald-200"><span className="size-1.5 rounded-full bg-emerald-300"/>Active</span>
                </div>
                <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{plan.name}{pass?" pass":""}</h2>
                <p className="text-sm text-blue-100">{isPremium&&!pass&&(usage.annual?"Yearly · ":"Monthly · ")}{isPremium?"Ad-free tools":"Free tools with ads"} · {usage.files} documents per link</p>
              </div>
              <div className="relative flex flex-wrap items-end justify-between gap-4 border-t border-white/20 pt-5">
                <div><p className="mb-1 text-xs text-blue-200">{pass?"Pass expires":isPremium?"Paid access through":"Daily reset"}</p>
                  <p className="text-sm font-semibold">{date(usage.endsAt??usage.reset)}</p></div>
                <Link href="/pricing" className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-50">{isPremium?"Compare plans":"Upgrade plan"} <i className="ri-arrow-right-up-line ml-1"/></Link>
              </div>
            </section>
            <section className={panel+" flex flex-col justify-between gap-5"}>
              <h2 className="text-lg font-bold">Link usage</h2>
              <div className="flex items-center gap-5 sm:gap-7">
                <div className="relative grid size-24 shrink-0 place-items-center sm:size-28">
                  <svg viewBox="0 0 110 110" aria-hidden="true" className="absolute inset-0 -rotate-90 fill-none stroke-[9]">
                    <circle cx="55" cy="55" r="47" className="stroke-slate-100 dark:stroke-zinc-800"/>
                    {ratio>0&&<circle cx="55" cy="55" r="47" pathLength="100" strokeDasharray={ratio*100+" 100"} strokeLinecap="round" className="stroke-blue-600"/>}
                  </svg>
                  <div className="text-center"><b className="text-2xl">{Math.round(ratio*100)}%</b><p className="text-xs text-slate-500 dark:text-zinc-400">used</p></div>
                </div>
                <div><p className="text-2xl font-bold tabular-nums">{usage.available} <span className="text-sm font-medium">left</span></p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">{usage.used} of {usage.links} included links used</p>
                  <p className="mt-2 text-sm font-semibold text-indigo-600 dark:text-indigo-300"><i className="ri-gift-line mr-1"/>{usage.bonus} bonus links</p>
                </div>
              </div>
              <p className="border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400"><i className="ri-time-line mr-1"/>{isPremium&&usage.reset===usage.endsAt?"Allowance ends ":"Resets "}{date(usage.reset)}</p>
            </section>
          </div>)}
        {demo?<TestBilling key={user.uid} user={user} history={history} showAll={()=>setHistory(true)}/>:
          <section className={panel}><h2 className="font-bold">Payment history</h2><p className="mt-2 text-sm">Online checkout is not available yet.</p></section>}
        {!history&&<Link href="/rewards" className="group flex items-center gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/80 p-5 dark:border-indigo-900 dark:bg-indigo-950/40">
          <i className="ri-gift-2-line grid size-11 shrink-0 place-items-center rounded-xl bg-white text-xl text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200"/>
          <div className="flex-1"><h2 className="font-semibold">Rewards &amp; codes</h2><p className="text-sm text-slate-600 dark:text-zinc-400">Redeem a winner code or invite a friend for bonus links.</p></div>
          <i className="ri-arrow-right-line text-xl transition-transform group-hover:translate-x-1"/>
        </Link>}
      </main>
    </div>
  </div>;
}
