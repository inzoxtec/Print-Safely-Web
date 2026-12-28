"use client";
import { useEffect, useState } from "react";
import { marketFor, validCatalog, type Market } from "@/lib/regional-pricing";

export function useMarket() {
  const [market,setMarket]=useState<Market|null>(null);
  useEffect(()=>{
    let active=true;
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),6000);
    async function resolveMarket() {
      try {
        // The Next.js dev server has no trusted location. Show a USD preview there.
        if (process.env.NODE_ENV === "development" && location.port === "3000") return marketFor();
        const response = await fetch("/.netlify/functions/market",{
          cache:"no-store", signal:controller.signal, redirect:"error"
        });
        if (!response.ok) return marketFor();
        const result = await response.json();
        return marketFor({geo:{country:{code:result.country}}});
      } catch { return marketFor(); }
    }
    async function loadPrices(){
      const response=await fetch("/api/pricing",{cache:"no-store",signal:controller.signal});
      const data=await response.json();
      if(!response.ok || !validCatalog(data))throw Error();
      return data;
    }
    Promise.all([resolveMarket(),loadPrices()]).then(([result,catalog])=>{
      if(active)setMarket({...result,catalog});
    }).catch(()=>{if(active)setMarket({...marketFor(),unavailable:true})}).finally(()=>clearTimeout(timeout));
    return ()=>{active=false;clearTimeout(timeout);controller.abort()};
  },[]);
  return market;
}

export function MarketLabel({market}:{market:Market|null}) {
  const region = market?.country
    ? new Intl.DisplayNames(["en"],{type:"region"}).of(market.country)
    : "International preview";
  return <span role="status" className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
    <i className="ri-map-pin-2-line text-blue-500" aria-hidden/>
    {market?.unavailable ? "Prices unavailable. Reload to retry." : market ? region+" · "+market.currency : "Checking location…"}
    <i className="ri-lock-line" aria-label="Automatic region"/>
  </span>;
}
