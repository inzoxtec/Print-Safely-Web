import {sandboxGateway,signed,subscribe,syncSubscription} from "@/lib/test-subscriptions";
import { randomUUID } from "node:crypto";
import Razorpay from "razorpay";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { readAction } from "@/lib/api-body";
import { allowance, grantTerms, limitsFor, validGrant } from "@/lib/plans";
import { billingQuote, defaults, validCatalog } from "@/lib/regional-pricing";

const reply=(value:object,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
const fail=(error:string,status=400)=>reply({error},status);
const orderPattern=/^order_[a-zA-Z0-9]+$/;
const paymentPattern=/^pay_[a-zA-Z0-9]+$/;

// Test-only adapter. Never reuse this simulated market or emulator identity in production.
export async function checkout(request:Request,endpoint?:"create"|"verify"){
  if(process.env.NODE_ENV!=="development" || process.env.NEXT_PUBLIC_FIREBASE_EMULATORS!=="true" ||
     process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!=="demo-safelyprint" ||
     process.env.FIRESTORE_EMULATOR_HOST!=="127.0.0.1:8080" ||
     process.env.FIREBASE_AUTH_EMULATOR_HOST!=="127.0.0.1:9099")
    return fail("Checkout is closed.",404);
  const host=request.headers.get("host");
  if((host!=="127.0.0.1:3126" && host!=="localhost:3126") || request.headers.get("origin")!=="http://"+host)
    return fail("Open the demo directly at http://127.0.0.1:3126/pricing and refresh before checking out.",403);
  const config=sandboxGateway();
  if(!config)return fail("Razorpay Test Mode keys are not configured.",503);
  const {key,secret,gateway}=config;
  const input=await readAction(request,4096,endpoint?[endpoint]:["create","verify","recover","subscription","cancelSubscription","history"],endpoint);
  if(input instanceof Response)return input;
  const {body}=input;
  try{
    const app=adminApp();
    const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    const identity=token && await getAuth(app).verifyIdToken(token,true).catch(()=>null);
    if(!identity)return fail("Sign in to the local demo first.",401);
    const {uid}=identity;
    if(endpoint && body.subscriptionId!==undefined)return fail("Use subscription checkout for recurring plans.");
    const razorpay=new Razorpay({key_id:key,key_secret:secret});
    const db=getFirestore(app);
    const member=db.collection("memberships").doc(uid);
    const orders=db.collection("sandboxOrders");
    const slot=db.collection("sandboxSubscribers").doc(uid);
    if(body.action==="history"){
      // Only show verified payments belonging to the signed-in demo account.
      const rows=await db.collection("sandboxPayments").where("uid","==",uid).get();
      const items=rows.docs.map(doc=>({id:doc.id,data:doc.data()}))
        .sort((a,b)=>(b.data.at??b.data.start)-(a.data.at??a.data.start)).slice(0,50);
      const sources=items.map(({data})=>data.subscriptionId?
        db.collection("sandboxSubscriptions").doc(data.subscriptionId):orders.doc(data.orderId));
      const details=sources.length?await db.getAll(...Array.from(new Map(sources.map(ref=>[ref.path,ref])).values())):[];
      const byPath=new Map(details.map(d=>[d.ref.path,d.data()]));
      return reply({payments:items.flatMap(({id,data},i)=>{
        const source=byPath.get(sources[i].path);
        if(!source || source.uid!==uid || !validGrant(source.plan,source.months))return [];
        return [{id,reference:sources[i].id,plan:source.plan,months:source.months,amount:data.amount,
          currency:data.currency,at:data.at??data.start,cycle:!!data.subscriptionId}];
      })});
    }
    if(body.action==="subscription" || body.action==="cancelSubscription"){
      const current=(await slot.get()).data();
      if(!current?.id)return reply({status:"none"});
      if(body.action==="cancelSubscription" && body.subscriptionId!==current.id)return fail("Refresh your billing details.",409);
      return reply({subscriptionId:current.id,...await syncSubscription(db,gateway,current.id,uid,body.action==="cancelSubscription")});
    }
    if(body.action==="create"){
      const {plan,months}=body;
      if(!validGrant(plan,months) || (endpoint && months!==0))return fail("Invalid plan or duration.");
      const requested=body.amount??body.expectedAmount;
      if(!Number.isSafeInteger(requested) || requested<100 || (body.currency!==undefined && body.currency!=="INR"))
        return fail("The minimum is 100 paise in INR.");
      const [pricing,account]=await db.getAll(db.doc("siteSettings/pricing"),member);
      const catalog=pricing.data()??defaults;
      if(!validCatalog(catalog) || catalog.version!==body.version ||
         catalog.hidden?.includes(plan+(months===12?"Year":"")))
        return fail("Pricing changed. Reload before continuing.",409);
      if(allowance(account.data()??{},Date.now()).plan!=="free")
        return fail("This demo account already has an active plan.",409);
      const {amount,currency}=billingQuote({geo:{country:{code:"IN"}}},"IN",plan,months===12,catalog);
      if(amount<100)return fail("The minimum is 100 paise.");
      if(amount!==requested || currency!=="INR")
        return fail("Check the displayed price and reload.",409);
      if(months!==0){
        if(body.autoRenew!==true)return fail("Confirm automatic renewal before continuing.");
        const subscriptionId=await subscribe(db,gateway,uid,{plan,months,amount,currency,
          limits:limitsFor(plan,catalog.limits),version:catalog.version});
        if(!subscriptionId)return fail("Check your existing subscription in Billing before continuing.",409);
        return reply({subscriptionId,amount,currency});
      }
      const pointer=(await slot.get()).data();
      if(pointer && !["cancelled","completed","expired"].includes(pointer.status) && (pointer.id || pointer.until>Date.now()))
        return fail("Check your subscription in Billing first.",409);
      const receipt="sp_"+randomUUID();
      const order=await razorpay.orders.create({amount,currency,receipt});
      if(!orderPattern.test(order.id) || order.amount!==amount || order.currency!==currency ||
         order.receipt!==receipt || order.status!=="created")throw Error();
      await orders.doc(order.id).create({uid,plan,months,amount,currency,receipt,created:Date.now(),
        limits:limitsFor(plan,catalog.limits),version:catalog.version,status:"created"});
      return reply({order_id:order.id,amount,currency});
    }

    if(typeof body.subscriptionId==="string" && /^sub_[A-Za-z0-9]+$/.test(body.subscriptionId)){
      const saved=await db.collection("sandboxSubscriptions").doc(body.subscriptionId).get();
      if(!saved.exists||saved.get("uid")!==uid)return fail("Subscription unavailable.",404);
      if(body.action==="verify" && (body.razorpay_subscription_id!==saved.id ||
        typeof body.razorpay_payment_id!=="string" || !paymentPattern.test(body.razorpay_payment_id) ||
        !signed(body.razorpay_payment_id+"|"+saved.id,body.razorpay_signature,secret)))
        return fail("Subscription confirmation failed.",403);
      return reply(await syncSubscription(db,gateway,saved.id,uid));
    }
    const id=body.orderId??body.razorpay_order_id;
    if(body.action==="verify" && (typeof body.razorpay_order_id!=="string" ||
      typeof body.razorpay_payment_id!=="string" || !paymentPattern.test(body.razorpay_payment_id) ||
      typeof body.razorpay_signature!=="string" || !body.razorpay_signature))return fail("Missing or invalid payment details.");
    if(typeof id!=="string" || !orderPattern.test(id))return fail("Invalid order.");
    const ref=orders.doc(id);
    const order=(await ref.get()).data();
    if(!order || order.months!==0 || order.uid!==uid)return fail("Order unavailable.",404);
    if(body.action==="verify"){
      const {razorpay_order_id,razorpay_payment_id,razorpay_signature}=body;
      if(razorpay_order_id!==ref.id || !signed(ref.id+"|"+razorpay_payment_id,razorpay_signature,secret))
        return fail("Payment signature mismatch.");
      if(order.status==="applied" && order.paymentId!==razorpay_payment_id)return fail("Payment does not match this order.");
    }
    if(order.status==="applied")return reply({success:true,applied:true});
    // A retry after a lost callback uses an authenticated server lookup of the saved order.
    const payments=await razorpay.orders.fetchPayments(ref.id);
    const payment=payments.items?.find(p=>
      p.order_id===ref.id && p.amount===order.amount && p.currency===order.currency &&
      p.status==="captured" && p.captured===true && p.amount_refunded===0 &&
      (body.action==="recover" || p.id===body.razorpay_payment_id));
    if(!payment || !paymentPattern.test(payment.id))return fail("No captured test payment yet. Check again shortly.",409);
    const receipt=db.collection("sandboxPayments").doc(payment.id);
    return await db.runTransaction(async tx=>{
      const [current,previous,user]=await tx.getAll(ref,receipt,member);
      const saved=current.data();
      if(!saved || saved.uid!==uid)return fail("Order unavailable.",404);
      if(saved.status==="applied")return saved.paymentId===payment.id?reply({success:true,applied:true}):fail("Order mismatch.",409);
      if(previous.exists || saved.status!=="created" || saved.amount!==payment.amount ||
         saved.currency!==payment.currency || !validGrant(saved.plan,saved.months))return fail("Order mismatch.",409);
      const now=Date.now();
      if(allowance(user.data()??{},now).plan!=="free")return fail("An existing plan prevents a second grant.",409);
      const grant=grantTerms(saved.plan,saved.months,now,{[saved.plan]:saved.limits});
      tx.create(receipt,{uid,orderId:ref.id,amount:saved.amount,currency:saved.currency,at:now});
      tx.update(ref,{status:"applied",paymentId:receipt.id,appliedAt:now});
      tx.set(member,{...grant,period:grant.plan+"-"+now},{merge:true});
      return reply({success:true,applied:true});
    });
  }catch(error){
    if((error as {statusCode?:number})?.statusCode===401)return fail("Razorpay authentication failed. Check the test keys.",401);
    return fail("Checkout unavailable. Check the payment status before retrying.",500);
  }
}
