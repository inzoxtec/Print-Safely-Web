import { createHmac, timingSafeEqual } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { allowance, plans, type Limits, type PaidPlan } from "./plans";

export function sandboxGateway(){
  const key=process.env.RAZORPAY_KEY_ID?.trim();
  const secret=process.env.RAZORPAY_KEY_SECRET?.trim();
  if(process.env.NODE_ENV!=="development" || process.env.NEXT_PUBLIC_FIREBASE_EMULATORS!=="true" ||
     process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="demo-safelyprint" ||
     process.env.FIRESTORE_EMULATOR_HOST!=="127.0.0.1:8080" ||
     process.env.FIREBASE_AUTH_EMULATOR_HOST!=="127.0.0.1:9099" ||
     !key || key!==process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || !/^rzp_test_[a-zA-Z0-9]+$/.test(key) || !secret)return null;
  const basic=Buffer.from(key+":"+secret).toString("base64");
  async function gateway(path:string,payload?:object){
    const response=await fetch("https://api.razorpay.com/v1/"+path,{
      method:payload?"POST":"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),
      headers:{Authorization:"Basic "+basic,"Content-Type":"application/json"},
      body:payload?JSON.stringify(payload):undefined
    });
    if(!response.ok)throw Object.assign(Error("Gateway request failed"),{statusCode:response.status});
    return response.json();
  }
  return {key,secret,gateway};
}
type Gateway=NonNullable<ReturnType<typeof sandboxGateway>>["gateway"];
type Terms={plan:PaidPlan;months:number;amount:number;currency:string;limits:Limits;version:number};
const subId=/^sub_[A-Za-z0-9]+$/;
const terminal=["cancelled","completed","expired"];
export function signed(data:string|Buffer,signature:unknown,secret:string){
  return typeof signature==="string" && /^[0-9a-f]{64}$/i.test(signature) &&
    timingSafeEqual(createHmac("sha256",secret).update(data).digest(),Buffer.from(signature,"hex"));
}

export async function subscribe(db:Firestore,gateway:Gateway,uid:string,terms:Terms){
  const slot=db.collection("sandboxSubscribers").doc(uid);
  const existing=await db.runTransaction(async tx=>{
    const current=(await tx.get(slot)).data();
    if(current && !terminal.includes(current.status) && (current.id || current.until>Date.now()))return current;
    tx.set(slot,{status:"reserving",until:Date.now()+60000});
    return null;
  });
  if(existing){
    if(existing.status==="created" && existing.plan===terms.plan && existing.months===terms.months &&
      existing.version===terms.version && existing.amount===terms.amount)return existing.id;
    return null;
  }
  const period=terms.months===12?"yearly":"monthly";
  const cache=db.collection("sandboxPlans").doc([terms.plan,period,terms.amount,terms.currency].join("-"));
  let planId=(await cache.get()).get("planId");
  if(!planId){
    const plan=await gateway("plans",{period,interval:1,item:{name:"SafelyPrint "+plans[terms.plan].name+" "+period,
      amount:terms.amount,currency:terms.currency}});
    if(!/^plan_[A-Za-z0-9]+$/.test(plan.id) || plan.period!==period || plan.item?.amount!==terms.amount ||
       plan.item?.currency!==terms.currency)throw Error();
    planId=plan.id;
    await cache.set({planId});
  }
  const sub=await gateway("subscriptions",{plan_id:planId,quantity:1,total_count:120/terms.months,
    customer_notify:true,expire_by:Math.floor(Date.now()/1000)+3600});
  if(!subId.test(sub.id)||sub.plan_id!==planId||sub.status!=="created")throw Error();
  const saved={...terms,uid,id:sub.id,planId,status:sub.status,created:Date.now()};
  const batch=db.batch();
  batch.create(db.collection("sandboxSubscriptions").doc(sub.id),saved);
  batch.set(slot,saved);
  await batch.commit();
  return sub.id as string;
}

// The same reconciliation runs after checkout, on billing refresh and for signed events.
// A mandate authorization alone does not pay an invoice.
export async function syncSubscription(db:Firestore,gateway:Gateway,id:string,uid?:string,cancel=false){
  if(!subId.test(id))throw Error();
  const ref=db.collection("sandboxSubscriptions").doc(id);
  const saved=(await ref.get()).data();
  if(!saved || (uid!==undefined && saved.uid!==uid))throw Error();
  const path="subscriptions/"+id;
  let sub=await gateway(path);
  if(sub.id!==id || sub.plan_id!==saved.planId || sub.quantity!==1)throw Error();
  if(cancel && uid && !terminal.includes(sub.status)){
    sub=await gateway(path+"/cancel",{cancel_at_cycle_end:false});
    if(sub.id!==id || sub.status!=="cancelled")throw Error();
  }
  const slot=db.collection("sandboxSubscribers").doc(saved.uid);
  const member=db.collection("memberships").doc(saved.uid);
  const invoices=sub.paid_count>0 ? await gateway("invoices?subscription_id="+id+"&count=100") : {items:[]};
  type Invoice={id:string;status:string;amount:number;amount_paid:number;currency:string;payment_id:string;
    billing_start:number;billing_end:number;subscription_id?:string};
  const now=Date.now();
  const invoice=(invoices.items as Invoice[]).filter(i=>i.status==="paid" && (!i.subscription_id||i.subscription_id===id) &&
    i.amount===saved.amount && i.amount_paid===saved.amount && i.currency===saved.currency &&
    /^pay_[a-zA-Z0-9]+$/.test(i.payment_id) && Number.isSafeInteger(i.billing_start) &&
    Number.isSafeInteger(i.billing_end) && i.billing_start*1000<=now && i.billing_end*1000>now)
    .sort((a,b)=>b.billing_start-a.billing_start)[0];
  if(invoice){
    const payment=await gateway("payments/"+invoice.payment_id);
    if(payment.id!==invoice.payment_id || payment.invoice_id!==invoice.id || payment.amount!==saved.amount ||
      payment.currency!==saved.currency || payment.status!=="captured" || !payment.captured || payment.amount_refunded!==0)
      throw Error("Payment requires review");
  }
  return db.runTransaction(async tx=>{
    const [pointer,record,account]=await tx.getAll(slot,ref,member);
    if(pointer.get("id")!==id)return {applied:false,status:"superseded"};
    const status=terminal.includes(record.get("status"))?record.get("status"):sub.status;
    const receipt=invoice?db.collection("sandboxPayments").doc(invoice.payment_id):null;
    const prior=receipt?await tx.get(receipt):null;
    tx.update(slot,{status});
    tx.update(ref,{status});
    const data=account.data()??{};
    const active=allowance(data,now).plan!=="free";
    const result={status,plan:saved.plan,months:saved.months,amount:saved.amount,
      applied:active && data.subscriptionId===id,end:data.subscriptionId===id?data.end:null};
    if(!invoice || !receipt || prior?.exists || (active && data.subscriptionId!==id))return result;
    const start=invoice.billing_start*1000,end=invoice.billing_end*1000;
    if(data.subscriptionId===id && data.end>=end)return result;
    tx.create(receipt,{uid:saved.uid,subscriptionId:id,invoiceId:invoice.id,amount:saved.amount,currency:saved.currency,start,end});
    tx.set(member,{subscriptionId:id,plan:saved.plan,start,end,grantedLimits:saved.limits,
      period:saved.plan+"-"+start,used:0},{merge:true});
    return {...result,applied:true,end};
  });
}

// Localhost cannot receive public callbacks. Check overdue renewals on the next
// membership refresh. A failed lookup never extends the previous paid period.
export async function refreshSandboxRenewal(db:Firestore,uid:string){
  const config=sandboxGateway();
  if(!config)return;
  const slot=db.collection("sandboxSubscribers").doc(uid);
  const id=await db.runTransaction(async tx=>{
    const current=(await tx.get(slot)).data();
    const now=Date.now();
    if(!current?.id || terminal.includes(current.status) || current.nextCheck>now)return null;
    const member=(await tx.get(db.collection("memberships").doc(uid))).data();
    if(member && member.subscriptionId===current.id && member.end>now)return null;
    tx.update(slot,{nextCheck:now+60000});
    return current.id;
  });
  if(id)await syncSubscription(db,config.gateway,id,uid);
}
