"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Header from "@/app/components/Header";
import Footer from "@/app/components/Footer";
import { amountMinor, displayAmount } from "@/lib/regional-pricing";
import { MarketLabel, useMarket } from "@/app/components/RegionalPricing";
import { useServerPlans,limitsFor } from "@/lib/plans";
import { membership } from "@/lib/membership";
import { useAuth } from "@/context/AuthContext";

type Status = {spinPaused?:boolean; prizeExpires?:number; prizeExpired?:boolean; referralCount:number; joined:boolean; firstLink:boolean; promo:boolean; invite?:string; spun?:boolean; won?:boolean; prize?:string; usage:{bonus:number}};
const panel="rounded-3xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900";
const button="cursor-pointer rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-default disabled:opacity-50";
const field="w-full rounded-xl border border-zinc-300 p-3 text-sm dark:border-zinc-700";
export default function Rewards() {
  const {user}=useAuth();
  return <RewardsContent key={user?.uid ?? "guest"}/>;
}

function RewardsContent(){
  const {user,usage}=useAuth();
  const market=useMarket();
  const [previewTurns,setPreviewTurns]=useState(0);
  const [status,setStatus]=useState<Status>();
  const [busy,setBusy]=useState(false);
  const [spinning,setSpinning]=useState(false);
  const [notice,setNotice]=useState("");
  const [code,setCode]=useState("");
  const [invite,setInvite]=useState("");
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    let active=true;
    const ref=new URLSearchParams(location.search).get("ref");
    if (ref) sessionStorage.setItem("referral",ref);
    const pending=sessionStorage.getItem("referral");

    if(user && useServerPlans) membership(user,"status").then(s=>{if(active){setStatus(s);if(pending)setInvite(pending)}}).catch(e=>{if(active)setNotice(e.message)});
    return ()=>{active=false};
  },[user]);
  const enabled=!!user?.emailVerified && status?.promo && !busy;
  const preview = !useServerPlans || status?.promo === false;
  async function previewSpin(){
    if(spinning) return;
    setSpinning(true);
    setPreviewTurns(n=>n+1);
    await new Promise(resolve=>setTimeout(resolve,2200));
    setSpinning(false);
  }
  async function run(action:string,input=""){
    if(!user || !enabled) return;
    setBusy(true);setNotice("");
    try {
      const result=await membership(user,action,{code:input});
      if(action==="spin"){
        setSpinning(true);
        await new Promise(resolve=>setTimeout(resolve,2200));
        setSpinning(false);
      }
      setStatus(old=>old && {...old,...result,...(action==="redeem" && old.prize===input.trim().toUpperCase()?{prize:undefined}:{})});
      if(action==="join"){sessionStorage.removeItem("referral");setInvite("");setNotice("Invitation accepted. Create your first link to qualify.")}
      if(action==="redeem"){setCode("");setNotice(result.message)}
    } catch(e){setNotice(e instanceof Error?e.message:"Please try again.")}
    finally{setBusy(false)}
  }
  return <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-white">
    <Header/>
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/pricing" className="font-semibold text-blue-600 dark:text-blue-400">← Compare plans</Link>
        <MarketLabel market={market}/>
      </div>
      <h1 className="mt-6 text-4xl font-bold tracking-tight">SafelyPrint rewards</h1>
      <p>Invite a friend, enter a quiz winner code or try a free spin. No purchase required.</p>
      {!useServerPlans ? <p>Demo mode. Try the wheel without using your real spin. No prizes, codes or referral credits are issued here.</p> : !user ? <Link className={button+" inline-block"} href="/login?redirectTo=/rewards">Sign in to check eligibility</Link> :
        !user.emailVerified ? <p><Link className="font-semibold text-blue-600 underline" href="/dashboard/account">Verify your email in Account settings</Link> to participate.</p> :
        status && !status.promo ? <p>Preview only. The rewards campaign has not started.</p> : null}
      {notice && <p role="status" className="rounded-xl bg-blue-50 p-4 text-blue-900 dark:bg-blue-950 dark:text-blue-200">{notice}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="flex flex-col items-center gap-5 rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-indigo-900 p-7 text-center text-white">
          <h2 className="text-2xl font-bold">Spin for a month of Basic</h2>
          <p className="rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold text-blue-50">
            {market?.catalog ? displayAmount(market,amountMinor(market,"basic"))+" value · " : ""}{limitsFor("basic",market?.catalog?.limits).links} links · {limitsFor("basic",market?.catalog?.limits).files} files per link
          </p>
          <p className="text-sm text-blue-100">One lifetime spin per verified free account. Each spin has a 1 in 1,000 chance of winning.</p>
          <div aria-hidden className="relative my-3 grid aspect-square w-full max-w-64 place-items-center">
            <div className="absolute inset-0 rounded-full border-8 border-blue-300 shadow-xl transition-transform duration-[2200ms] ease-out motion-reduce:transition-none" style={{background:"repeating-conic-gradient(#2563eb 0deg 30deg,#4338ca 30deg 60deg)",transform:preview?"rotate("+previewTurns*1515+"deg)":spinning||status?.spun?"rotate(1515deg)":"none"}}>
              {Array.from({length:12},(_,i)=><i key={i} className="ri-sparkling-fill absolute inset-2 text-2xl text-blue-100" style={{transform:"rotate("+(i*30+15)+"deg)"}}/>)}
            </div>
            <i className="ri-arrow-down-s-fill absolute -top-9 text-6xl text-amber-300"/>
            <i className="ri-gift-2-line z-10 grid size-24 place-items-center rounded-full bg-white text-5xl text-blue-700 shadow-lg"/>
          </div>
          <button className={button+" w-full border border-blue-400"} disabled={preview?spinning:!enabled||status?.spun||status?.spinPaused||usage.plan!=="free"} onClick={()=>preview?previewSpin():run("spin")}>{spinning?"Spinning…":preview?"Try a demo spin":status?.spun?"Spin used":status?.spinPaused?"Spins paused":usage.plan!=="free"?"Available on Free":"Spin free"}</button>
          <div aria-live="polite" className="max-w-full text-sm">
            {preview && !spinning && previewTurns>0 && <p>Demo complete. No prize was issued and your free spin is still available when the campaign opens.</p>}
            {status?.spun && (status.prize ? (
              status.prizeExpired ? <p>Your prize has expired.</p> :
              <div className="space-y-3">
                <p>You won one month of Basic!{status.prizeExpires && " Claim by "+new Date(status.prizeExpires).toLocaleDateString()+"."}</p>
                <button className="rounded-xl bg-white px-4 py-3 font-semibold text-blue-800 disabled:opacity-60" disabled={!enabled || usage.plan!=="free"} onClick={()=>run("redeem",status.prize)}>
                  {usage.plan==="free"?"Claim my free month":"Claim when your plan ends"}
                </button>
              </div>
            ) : status.won?"Your free month was claimed.":"No prize this time. Your spin has been used.")}
          </div>
          <p className="text-xs text-blue-100">The server draws the result at random. The wheel just shows the animation. A win is saved to your account for 90 days. No code entry or payment is needed.</p>
        </section>
        <div className="space-y-5">
          <section className={panel+" space-y-4"}>
            <h2 className="text-xl font-bold">Won a social quiz?</h2>
            <p className="text-sm">Enter the code the organizer sent you privately. It works once on your verified free account. Spin winners claim directly on the wheel.</p>
            <input aria-label="Winner code" className={field} value={code} onChange={e=>setCode(e.target.value)} disabled={!enabled} placeholder="Winner code" maxLength={24}/>
            <button disabled={!enabled||!code} onClick={()=>run("redeem",code)} className={button}>Redeem code</button>
          </section>
          <section className={panel+" space-y-4"}>
            <h2 className="text-xl font-bold">Invite a friend</h2>
            <p className="text-sm">Send your invitation to a verified friend. They must accept before creating their first print link. When they create it, you each earn one bonus link. The first 10 friends to qualify count.</p>
            {status && <p className="text-sm font-semibold">{status.referralCount} of 10 friends qualified · {usage.bonus} bonus links left</p>}
            {status && status.referralCount>=10 ? <p>Referral limit reached.</p> : status?.invite?<button className={button} onClick={async()=>{
              try {await navigator.clipboard.writeText(location.origin+"/rewards?ref="+status.invite);setCopied(true)}
              catch{setNotice("Your invite code is "+status.invite)}
            }}>{copied?"Invite copied":"Copy invitation"}</button>:<button className={button} disabled={!enabled} onClick={()=>run("invite")}>Create my invitation</button>}
            {status?.joined ? <p>{status.firstLink ? "Invitation used." : "Invitation accepted. Create your first link to qualify."}</p> : status?.firstLink ? <p className="text-sm">Invitations must be accepted before your first print link.</p> : <>
            <input aria-label="Referral code" className={field} value={invite} onChange={e=>setInvite(e.target.value)} disabled={!enabled} placeholder="Friend’s referral code" maxLength={24}/>
            <button className="cursor-pointer font-semibold text-blue-600 disabled:opacity-50 dark:text-blue-400" disabled={!enabled||!invite} onClick={()=>run("join",invite)}>Accept invitation</button>
            </>}
          </section>
        </div>
      </div>
    </main><Footer/>
  </div>
}
