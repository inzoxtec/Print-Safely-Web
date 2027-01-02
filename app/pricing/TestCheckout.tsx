"use client";

import {checkoutRequest as request} from "@/lib/checkout-client";
import Link from "next/link";
import {useState} from "react";
import type {User} from "firebase/auth";
import {useAuth} from "@/context/AuthContext";
import {plans,type Plan} from "@/lib/plans";

type Confirmation={razorpay_order_id?:string;razorpay_subscription_id?:string;razorpay_payment_id:string;razorpay_signature:string};
type Options={key:string;order_id?:string;subscription_id?:string;amount?:number;currency?:string;name:string;description:string;
  retry:{enabled:boolean};handler:(data:Confirmation)=>void;modal:{ondismiss:()=>void}};
type Checkout=new(options:Options)=>{open:()=>void;on:(name:"payment.failed",handler:()=>void)=>void};
type Selection={plan:Plan;months:number;amount:number;version:number};

async function loadCheckout(){
  const root=window as Window & {Razorpay?:Checkout};
  if(!root.Razorpay)await new Promise<void>((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://checkout.razorpay.com/v1/checkout.js";
    script.referrerPolicy="no-referrer";
    script.onload=()=>resolve();
    script.onerror=()=>{script.remove();reject(Error("Could not load Razorpay. Please retry."))};
    document.head.appendChild(script);
  });
  if(!root.Razorpay)throw Error("Checkout is unavailable.");
  return root.Razorpay;
}
export default function TestCheckout(props:Selection){
  const {user,loading}=useAuth();
  if(loading)return <p>Checking demo account…</p>;
  if(!user)return <Link className="block font-semibold underline" href="/login?redirectTo=/pricing">Sign in to a demo account</Link>;
  return <Payment key={user.uid} {...props} user={user}/>;
}

function Payment({user,plan,months,amount,version}:Selection & {user:User}){
  const storageKey=[months?"sp-test-sub":"sp-test-order",user.uid,plan,months].join(".");
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  const [notice,setNotice]=useState("");
  const [order,setOrder]=useState(()=>sessionStorage.getItem(storageKey));
  const error=(e:unknown)=>setNotice(e instanceof Error?e.message:"Could not confirm payment.");
  async function confirm(id:string,data?:Confirmation){
    setBusy(true);
    setNotice("Checking the test payment…");
    try{
      const result=await request(user,{action:data?"verify":"recover",...(months?{subscriptionId:id}:{orderId:id}),
        razorpay_subscription_id:data?.razorpay_subscription_id,
        razorpay_order_id:data?.razorpay_order_id,razorpay_payment_id:data?.razorpay_payment_id,
        razorpay_signature:data?.razorpay_signature});
      if(!result.applied)throw Error("No current paid period confirmed. Check Billing for the latest status.");
      sessionStorage.removeItem(storageKey);
      setOrder(null);
      setDone(true);
      setNotice("Demo access activated. No real money was charged.");
      window.dispatchEvent(new Event("membership-changed"));
    }catch(e){error(e)}finally{setBusy(false)}
  }
  async function start(){
    if(busy || done || (months && !consent))return;
    setBusy(true);
    setNotice("Preparing test checkout…");
    try{
      const key=process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      if(!key?.startsWith("rzp_test_"))throw Error("Razorpay test checkout is not configured.");
      const result=await request(user,{action:"create",plan,months,version,amount,currency:"INR",autoRenew:months!==0 && consent});
      if(result.amount!==amount || result.currency!=="INR")
        throw Error("Test order details changed. Reload the page.");
      const id=months?result.subscriptionId:result.order_id;
      if(typeof id!=="string" || !id.startsWith(months?"sub_":"order_"))throw Error("Invalid checkout reference.");
      sessionStorage.setItem(storageKey,id);
      setOrder(id);
      const Razorpay=await loadCheckout();
      let confirming=false,failed=false;
      const checkout=new Razorpay({key,retry:{enabled:false},...(months?{subscription_id:id}:{order_id:id,amount,currency:"INR"}),
        name:"SafelyPrint Test",description:plans[plan].name+(months?" · "+months+" month(s)":" pass"),
        handler:data=>{confirming=true;void confirm(id,data)},
        modal:{ondismiss:()=>{if(!confirming){setBusy(false);if(!failed)setNotice("Checkout cancelled. Check the payment status before retrying.")}}}});
      checkout.on("payment.failed",()=>{
        if(confirming)return;
        failed=true;
        setBusy(false);
        setNotice("Payment failed. Check the last payment before trying again.");
      });
      setNotice("");
      checkout.open();
    }catch(e){error(e);setBusy(false)}
  }
  return <section className="mx-auto my-4 max-w-md space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
    <p className="font-semibold">Razorpay Test Mode · No real charges</p>
    <p>Use demo details only. Access applies to this local demo account.</p>
    {months>0 && !done && <label className="flex items-start gap-3 text-left">
      <input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)} className="mt-1 size-4 shrink-0"/>
      <span>I authorize automatic test charges of {new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(amount/100)} every {months===12?"year":"month"} for up to {120/months} payments. I can stop renewal in Billing.</span>
    </label>}
    {done?<Link className="block font-bold underline" href="/dashboard/billing">View demo membership</Link>:
      <div className="flex flex-wrap items-center justify-center gap-3">
        {order && <button disabled={busy} className="cursor-pointer font-semibold underline" onClick={()=>confirm(order)}>{months?"Check subscription":"Check last order"}</button>}
        <button disabled={busy || (months>0 && !consent)} className="cursor-pointer rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50" onClick={start}>
          {busy?"Please wait…":months?"Authorize test subscription":order?"Start new test order":"Pay "+new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(amount/100)+" · Test Mode"}
        </button>
      </div>}
    {months>0 && !done && <Link className="block font-semibold underline" href="/dashboard/billing">Manage test subscription</Link>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
