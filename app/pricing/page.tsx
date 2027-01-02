"use client";

import {useAuth} from "@/context/AuthContext";
import { useState } from "react";
import Link from "next/link";
import Header from "@/app/components/Header";
import Footer from "@/app/components/Footer";
import { monthly, passes, plans, limitsFor, type Plan } from "@/lib/plans";
import TestCheckout from "./TestCheckout";
import { amountMinor, displayAmount, marketFor } from "@/lib/regional-pricing";
import { MarketLabel, useMarket } from "@/app/components/RegionalPricing";

const groups = ["Day passes","Monthly","Yearly"];
const icons = ["ri-flashlight-line","ri-stack-line","ri-vip-crown-line"];
const card = "rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900";

export default function PricingPage() {
  const {user,isPremium,usage,planUnavailable}=useAuth();
  const [group,setGroup] = useState(isPremium && !plans[usage.plan].days ? (usage.annual?2:1) : 0);
  const [selected,setSelected] = useState<Plan|null>(null);
  const region=useMarket();
  const sandbox=process.env.NODE_ENV==="development" &&
    process.env.NEXT_PUBLIC_FIREBASE_EMULATORS==="true" &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==="demo-safelyprint";
  const market=sandbox && region ? {...region,...marketFor({geo:{country:{code:"IN"}}})} : region;
  const limits=(plan:Plan)=>limitsFor(plan,market?.catalog?.limits);
  const yearly = group === 2;
  const price = (key:Plan) => market?.unavailable ? "Unavailable" : market ? displayAmount(market,amountMinor(market,key,yearly)) : "…";
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-white">
      <Header/>
      <main className="mx-auto max-w-6xl px-5 py-10 md:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Link href="/rewards" className="font-semibold text-blue-600 dark:text-blue-400"><i className="ri-gift-line mr-2"/>Rewards &amp; promo codes</Link>
          {sandbox?<span className="rounded-xl bg-amber-100 px-4 py-2 font-bold text-amber-950">Test Mode · Simulated India · INR</span>:<MarketLabel market={market}/>}
        </div>
        <div className="mx-auto my-9 max-w-3xl text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Share more files in <span className="text-blue-600 dark:text-blue-400">one print link.</span></h1>
          <p className="mt-4 text-zinc-600 dark:text-zinc-400">All PDF tools are free. Choose a pass or plan for more links and an ad-free workspace.</p>
        </div>
        <section className={card+" flex flex-wrap items-center justify-between gap-4 px-6 py-5"}>
          <div className="flex items-center gap-4">
            <i className="ri-file-paper-2-line rounded-2xl bg-blue-50 p-3 text-2xl text-blue-600 dark:bg-blue-950 dark:text-blue-300"/>
            <div><h2 className="text-lg font-bold">Free with ads</h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{limits("free").files} documents per link · {limits("free").links} links per day · No card required</p>
            </div>
          </div>
          <Link href={isPremium?"/dashboard/billing":"/upload"} className="rounded-xl bg-zinc-100 px-5 py-3 text-sm font-semibold dark:bg-zinc-800">{isPremium?"Manage my plan":"Create a free link"} <i className="ri-arrow-right-up-line"/></Link>
        </section>
        <div className="mx-auto my-8 flex max-w-md rounded-2xl bg-zinc-200/70 p-1.5 dark:bg-zinc-800" role="group" aria-label="Plan duration">
          {groups.map((label,i)=><button key={label} aria-pressed={group===i} onClick={()=>{setGroup(i);setSelected(null)}} className={"flex-1 cursor-pointer rounded-xl py-3 text-sm font-semibold "+(group===i?"bg-white text-blue-700 shadow-sm dark:bg-zinc-950 dark:text-blue-300":"")}>{label}</button>)}
        </div>
        {market && !market.unavailable && !market.country && <p className="mb-4 text-center text-sm text-zinc-600 dark:text-zinc-400">Location unavailable. Showing USD for reference only.</p>}
        {market?.catalog?.message && <p className="mb-5 text-center font-semibold text-blue-600">{market.catalog.message}</p>}
        {yearly && <p className="mb-5 text-center text-sm font-semibold">Billed yearly with automatic renewal. Your links refresh monthly.</p>}
        {(group===0?passes:monthly).every(key=>market?.catalog?.hidden?.includes(key+(yearly?"Year":""))) && <p className="text-center">No plans are currently available for this duration.</p>}
        <div className="grid gap-5 lg:grid-cols-3">
          {(group===0 ? passes : monthly).map((key,i)=>{
            if(market?.catalog?.hidden?.includes(key+(yearly?"Year":"")))return null;
            const p={...plans[key],...limits(key)};
            const current=isPremium && usage.plan===key && Boolean(usage.annual)===yearly;
            const featured=market?.catalog?.featured[group]===key;
            const saving=yearly && market?.catalog ? amountMinor(market,key)*12-amountMinor(market,key,true):0;
            return <article key={key} className={card+" flex flex-col gap-5 p-6 "+(featured?"ring-2 ring-blue-600":"")}>
              <h2 className="flex items-center gap-3 text-xl font-bold"><i className={icons[i]+" text-blue-500"}/>{p.name}</h2>
              <div><strong className="break-words text-3xl font-bold tracking-tight sm:text-4xl">{price(key)}</strong>
                {market && <span className="ml-2 text-sm text-zinc-500 dark:text-zinc-400">{p.days?"once":yearly?"/ year":"/ month"}</span>}
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">{p.days?p.days*24+" hours from activation":saving>0 && market?"Save "+displayAmount(market,saving)+" per year":"Links refresh monthly"}</p>
              </div>
              <ul className="space-y-3 border-t border-zinc-200 pt-5 text-sm dark:border-zinc-700">
                {[p.files+" documents per link",p.links+" print links per "+(p.days?"pass":"month"),"Ad-free PDF tools","WhatsApp and QR sharing"].map(item=><li key={item}><i className="ri-check-line mr-2 text-emerald-600"/>{item}</li>)}
              </ul>
              {current?<Link href="/dashboard/billing" className="mt-auto rounded-xl bg-emerald-50 py-3 text-center text-sm font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200"><i className="ri-check-line mr-1"/>Current plan · Manage</Link>:<button disabled={!market || market.unavailable} onClick={()=>setSelected(key)} aria-pressed={selected===key} className={"mt-auto cursor-pointer rounded-xl py-3 text-sm font-semibold disabled:opacity-50 "+(featured?"bg-blue-600 text-white hover:bg-blue-700":"bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300")}>{selected===key?"Selected":p.days?"Review pass":"Review plan"}</button>}
            </article>
          })}
        </div>
        <div aria-live="polite" className="mt-5 text-center text-sm">
          {selected && <div className={card+" mb-4 space-y-2 p-5"}>
            <h3 className="text-lg font-bold">{plans[selected].name} · {groups[group]} · {price(selected)}</h3>
            <p>{limits(selected).links} included links {group===0?"for this pass":"each month"} with up to {limits(selected).files} documents per link.</p>
            <p>{plans[selected].days ? "One-time pass for "+plans[selected].days*24+" hours. No automatic renewal." :
              "Renews automatically at "+price(selected)+" per "+(yearly?"year":"month")+". Cancel future renewals in Billing. Access continues through the paid period."}</p>
            {user && (isPremium||planUnavailable)?<p className="font-medium">{planUnavailable?"Plan status is unavailable. Please refresh.":"You can choose a new plan after your current access ends."} <Link href="/dashboard/billing" className="text-blue-600 underline">View billing</Link></p>:sandbox && market?.catalog && !market.unavailable ?
              <TestCheckout key={selected+group} plan={selected} months={plans[selected].days?0:yearly?12:1}
                amount={amountMinor(market,selected,yearly)} version={market.catalog.version}/> :
              <p>Checkout is coming soon. No payment or subscription has started.</p>}
            <Link href="/rewards" className="inline-block font-semibold text-blue-600 dark:text-blue-400">Have a winner code? Redeem it here</Link>
          </div>}
          <p className="text-zinc-600 dark:text-zinc-400">Prices apply to your region and cover digital sharing only. Your print shop charges separately for printing.</p>
        </div>
        <section className="mx-auto mt-12 max-w-3xl">
          <h2 className="mb-3 text-2xl font-bold">Before you share</h2>
          {[
            ["How is my country selected?","We use your network location to show regional prices. India uses INR. Other regions use their local price where available, or USD. Billing country must match your location before payment."],
            ["When does a link count?","Creating a new shareable link uses one credit. Sending that same link again does not use another. Deleting it does not restore the credit."],
            ["When do my links reset?","Free links refresh at midnight in India. Pass limits cover the entire pass. Monthly and yearly allowances refresh on the monthly anniversary. Unused included links do not roll over."],
            ["Which plans renew automatically?","Day passes end automatically. Monthly and yearly subscriptions renew at the selected interval with your approval. Cancelling stops future payments and keeps access until the paid period ends."],
            ["How do bonus links work?","Your plan allowance is used first. Referral bonuses are tracked separately and carry over until used."],
            ["Does my print shop need a plan?","No. The shop can open the link or scan the QR code. Your link expiry and print settings are separate from your plan duration."]
          ].map(([q,a])=><details className="border-b border-zinc-200 py-4 dark:border-zinc-800" key={q}><summary className="cursor-pointer font-semibold">{q}</summary><p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">{a}</p></details>)}
        </section>
      </main>
      <Footer/>
    </div>
  );
}
