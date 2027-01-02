"use client";
import {useEffect,useState} from "react";
import type {User} from "firebase/auth";
import {ownerRequest} from "./OwnerAccess";
import {monthly,passes,plans,limitsFor,type Plan} from "@/lib/plans";
import {amountMinor,displayAmount,marketFor,priceKeys,regions,unitSize,validCatalog,type Catalog} from "@/lib/regional-pricing";

const field="min-w-0 w-full rounded-xl border border-zinc-300 bg-white p-3 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const panel="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-900";
const names=new Intl.DisplayNames(["en"],{type:"region"});
const labels=["Day passes","Monthly","Yearly"];
const options=[passes,monthly,monthly];
const countries=[...regions].sort((a,b)=>String(names.of(a)).localeCompare(String(names.of(b))));
function marketOf(code:string){return marketFor({geo:{country:{code}}})}

export default function PricingEditor({user,visible,limitsOnly}:{user:User;visible:boolean;limitsOnly:boolean}){
  const [saved,setSaved]=useState<Catalog>();
  const [draft,setDraft]=useState<Catalog>();
  const [region,setRegion]=useState("IN");
  const [notice,setNotice]=useState("");
  const [locked,setLocked]=useState(true);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!visible || saved)return;
    let active=true;
    ownerRequest(user,{action:"pricing"}).then(({catalog,readOnly})=>{
      if(active){setSaved(catalog);setDraft(catalog);setLocked(readOnly);setNotice("")}
    }).catch(()=>{if(active)setNotice("Could not load prices. Reload the page to retry.")});
    return ()=>{active=false};
  },[visible,saved,user]);
  const dirty=JSON.stringify(saved)!==JSON.stringify(draft);
  useEffect(()=>{
    if(!dirty)return;
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  if(!draft || !saved)return <p role="status">{notice||"Loading prices…"}</p>;
  const market={...marketOf(region),catalog:draft};
  const unit=unitSize(market.currency);
  const rates=draft.prices[region]??{};
  const valid=validCatalog(draft);
  function update(next:Catalog){setDraft(next);setNotice("")}
  function changePrice(key:string,value:string){
    if(!draft)return;
    const prices={...draft.prices};
    const next={...rates};
    if(!value)delete next[key];
    else next[key]=Math.round(Number(value)*unit);
    if(Object.keys(next).length)prices[region]=next;
    else delete prices[region];
    update({...draft,prices});
  }
  function resetRegion(){
    if(!draft)return;
    const prices={...draft.prices};
    delete prices[region];
    update({...draft,prices});
    setRevision(n=>n+1);
  }
  async function save(){
    if(!draft||!valid||locked||busy||!dirty||!confirm("Publish all pricing, visibility and plan limit edits to the website?"))return;
    setBusy(true);
    try{
      const result=await ownerRequest(user,{action:"savePricing",catalog:draft});
      setDraft(result.catalog);setSaved(result.catalog);
      setNotice("Saved. Reload the pricing page to see the changes.");
    }catch(error){setNotice(error instanceof Error?error.message:"Could not save changes.")}
    finally{setBusy(false)}
  }
  const changed=regions.filter(code=>JSON.stringify(saved.prices[code])!==JSON.stringify(draft.prices[code]));
  return <form className="space-y-5" onSubmit={e=>{e.preventDefault();save()}}>
    <fieldset className="space-y-5" disabled={busy||locked}>
      {limitsOnly?<section className="box">
        <h2>Upload and link allowances</h2>
        <p className="muted">Changes apply to Free and new website grants. Existing grants keep their original limits. Mobile uploads stay unchanged.</p>
        {(Object.keys(plans) as Plan[]).map(key=>{
          const value=limitsFor(key,draft.limits);
          return <div key={key} className="record">
            <div className="min-w-28"><b>{plans[key].name}</b><p className="muted">{key==="free"?"Daily":plans[key].days?"Per pass":"Monthly"}</p></div>
            <div className="flex flex-wrap gap-4">{(["files","links"] as const).map(k=>
              <label className="text-sm" key={k}>{k==="files"?"Files per link":"Total links"}
                <input aria-label={plans[key].name+" "+k} type="number" required className="control ml-2 w-28" min={1} max={k==="files"?20:10000} value={value[k]||""}
                  onChange={e=>update({...draft,limits:{...draft.limits,[key]:{...value,[k]:Number(e.target.value)}}})}/>
              </label>)}</div>
          </div>
        })}
        <button type="button" className="quiet" onClick={()=>update({...draft,limits:{}})}>Restore default limits</button>
      </section>:<>
      <section className={panel+" space-y-4"}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-bold">Regional prices</h2>
          <label className="text-sm font-semibold">Edit market
            <select className={field+" mt-1"} value={region} onChange={e=>setRegion(e.target.value)}>
              {countries.map(c=><option key={c} value={c}>{names.of(c)} · {marketOf(c).currency}{draft.prices[c]?" · Edited":""}</option>)}
            </select>
          </label>
        </div>
        <p className="text-sm">Enter prices in {market.currency}. Clear a field to use its suggested price. Yearly prices default to eight monthly payments. Visibility applies to every country. Existing memberships are unchanged.</p>
        <p className="text-sm text-zinc-500">The US price also applies to USD previews and countries without a local price. Customer location stays automatic.</p>
        <div key={region+"-"+revision} className="grid gap-5 md:grid-cols-3">
          {options.map((group,i)=><div key={i} className="space-y-3 rounded-xl bg-zinc-50 p-4 dark:bg-zinc-800">
            <h3 className="font-bold">{labels[i]}</h3>
            {group.map((plan,j)=>{
              const key=priceKeys[i*3+j];
              const amount=amountMinor(market,plan,i===2);
              return <div key={key}><label className="block space-y-1 text-sm">
                <span className="flex flex-wrap justify-between gap-1"><b>{plans[plan].name}</b><span className="text-blue-600 dark:text-blue-300">{displayAmount(market,amount)}</span></span>
                <input aria-label={labels[i]+" "+plans[plan].name+" "+market.currency} className={field}
                  type="number" step={1/unit} min={1/unit} max={999999999/unit}
                  placeholder={String(amount/unit)} defaultValue={rates[key]===undefined?"":rates[key]/unit}
                  onChange={e=>changePrice(key,e.target.value)}/>
              </label>
              <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={!draft.hidden?.includes(key)} onChange={e=>update({...draft,hidden:e.target.checked?draft.hidden?.filter(k=>k!==key):[...(draft.hidden??[]),key]})}/> Show worldwide</label></div>
            })}
          </div>)}
        </div>
        <button type="button" className="text-sm font-semibold text-blue-600 dark:text-blue-300" onClick={resetRegion}>Restore defaults for {names.of(region)}</button>
      </section>
      <section className={panel+" space-y-4"}>
        <h2 className="text-xl font-bold">Pricing page display</h2>
        <label className="block text-sm">Offer message for all countries
          <input className={field+" mt-1"} maxLength={120} placeholder="Leave blank to hide" value={draft.message} onChange={e=>update({...draft,message:e.target.value})}/>
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          {options.map((group,i)=><label key={i} className="text-sm">Highlight · {labels[i]}
            <select className={field+" mt-1"} value={draft.featured[i]} onChange={e=>update({...draft,featured:draft.featured.map((p,j)=>i===j?e.target.value as Plan:p)})}>
              {group.map(p=><option key={p} value={p}>{plans[p].name}</option>)}
            </select>
          </label>)}
        </div>
      </section>
      </>}
    </fieldset>
    <section className={panel+" space-y-3 text-sm"}>
      <p>{dirty?"Unsaved pricing or limit changes "+changed.join(", "):"Saved version "+saved.version} · Checkout is offline</p>
      {!valid && <p role="alert" className="text-red-600">Check limits (1–20 files, 1–10,000 links) and use positive prices. A yearly plan cannot cost more than twelve monthly payments. Check all edited regions.</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={!valid||!dirty||busy||locked} className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?"Saving…":"Save changes"}</button>
        <button type="button" disabled={!dirty||busy} onClick={()=>{update(saved);setRevision(n=>n+1)}}>Discard changes</button>
        <a href="/pricing" target="_blank" rel="noopener" className="font-semibold text-blue-600">View published pricing ↗</a>
      </div>
      <p role="status">{notice}</p>
    </section>
  </form>
}
