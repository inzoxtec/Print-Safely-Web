import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {randomUUID, randomBytes} from "node:crypto";
import {initializeApp} from "firebase/app";
import {connectAuthEmulator, getAuth, signInWithEmailAndPassword, sendPasswordResetEmail, confirmPasswordReset, signInWithCustomToken} from "firebase/auth";
import {getFirestore,connectFirestoreEmulator,doc,setDoc,getDoc,terminate} from "firebase/firestore";
import {getAuth as adminAuth} from "firebase-admin/auth";
import {getFirestore as adminStore} from "firebase-admin/firestore";
import {adminApp} from "../lib/firebase-admin.mjs";
import ts from "typescript";
const require=createRequire(import.meta.url);
assert.equal(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,"demo-safelyprint");
assert.equal(process.env.NEXT_PUBLIC_FIREBASE_EMULATORS,"true");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,"127.0.0.1:8080");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,"127.0.0.1:9099");
const server=adminApp();
const auth=adminAuth(server),db=adminStore(server);
const web=initializeApp({projectId:"demo-safelyprint",apiKey:"demo-local-only"});
const client=getAuth(web),store=getFirestore(web);
connectAuthEmulator(client,"http://127.0.0.1:9099",{disableWarnings:true});
connectFirestoreEmulator(store,"127.0.0.1",8080);
function load(file,imports={},env=process.env) {
  const js=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022
  }}).outputText;
  const exports={};
  new Function("exports","require","process",js)(exports,id=>imports[id]??require(id),{env});
  return exports;
}
const {POST}=load("app/api/membership/route.ts",{"@/lib/plans":load("lib/plans.ts"),"@/lib/firebase-admin.mjs":{adminApp}});
const uid=randomUUID();
const id=()=>randomBytes(10).toString("hex");
try {
  await auth.createUser({uid,email:uid+"@example.invalid",emailVerified:true});
  const {user}=await signInWithCustomToken(client,await auth.createCustomToken(uid));
  const token=await user.getIdToken();
  const call=async(action,args={})=>{
    const r=await POST(new Request("http://localhost/api/membership",{method:"POST",
      headers:{Authorization:"Bearer "+token},body:JSON.stringify({action,...args})}));
    const data=await r.json();
    if(r.status>=500)throw Error(data.error);
    return data;
  };
  assert.equal((await call("status")).usage.available,3);
  const file={name:"test.pdf",type:"application/pdf",keyString:"test",ivString:"test",totalChunks:1};
  const publish=async(n=1)=>{
    const key=id();
    await setDoc(doc(store,"documents",key,"chunks","0_0"),{data:"test",fileIndex:0,chunkIndex:0});
    return call("publish",{id:key,files:Array(n).fill(file),hours:24,printLimit:1,pin:null,blur:false});
  };
  if (process.env.TEST_EXISTING_LINKS==="true") {
  const shared=store;
  await assert.rejects(setDoc(doc(shared,"memberships",uid),{plan:"gold"}),e=>e.code==="permission-denied");
  const link=id();
  const createdAt=new Date();
  await setDoc(doc(shared,"documents",link,"chunks","0_0"),{data:"test",fileIndex:0,chunkIndex:0});
  await setDoc(doc(shared,"documents",link),{docId:link,ownerUid:uid,files:[file],createdAt,
    expiresAt:new Date(createdAt.getTime()+86400000),printLimit:1,printCount:0,pinCode:null,blurEnabled:false,status:"active"});
  assert.equal((await getDoc(doc(shared,"documents",link))).data().ownerUid,uid);
  console.log("PASS: existing app-compatible direct Firestore link write and read");
  } else {
  await assert.rejects(setDoc(doc(store,"memberships",uid),{plan:"gold"}),e=>e.code==="permission-denied");
  await assert.rejects(setDoc(doc(store,"documents",id()),{ownerUid:uid}),e=>e.code==="permission-denied");
  assert((await publish(6)).error);
  const first=await publish(5);
  assert.equal((await getDoc(doc(store,"documents",first.id))).data().files.length,5);
  assert((await publish()).id);
  const race=await Promise.all([publish(),publish()]);
  assert.equal(race.filter(r=>r.id).length,1);
  assert.equal((await call("status")).usage.available,0);
  const pricing=load("lib/regional-pricing.ts",{"./plans":load("lib/plans.ts")});
  const {GET:fetchPrices}=load("app/api/pricing/route.ts",{"@/lib/regional-pricing":pricing,"@/lib/firebase-admin.mjs":{adminApp}});
  const {POST:manage}=load("app/api/admin/rewards/route.ts",{"@/lib/regional-pricing":pricing,"@/lib/plans":load("lib/plans.ts"),"@/lib/firebase-admin.mjs":{adminApp}});
  const ownerUid=randomUUID();
  process.env.REWARDS_OWNER_EMAIL=ownerUid+"@example.invalid";
  delete process.env.REWARDS_OWNER_UID;
  const password=randomUUID();
  await auth.createUser({uid:ownerUid,email:ownerUid+"@example.invalid",emailVerified:true,password});
  const ownerClient=getAuth(initializeApp({projectId:"demo-safelyprint",apiKey:"demo-local-only"},"owner"));
  connectAuthEmulator(ownerClient,"http://127.0.0.1:9099",{disableWarnings:true});
  const ownerEmail=ownerUid+"@example.invalid";
  await sendPasswordResetEmail(ownerClient,ownerEmail);
  const actions=await (await fetch("http://127.0.0.1:9099/emulator/v1/projects/demo-safelyprint/oobCodes")).json();
  const reset=actions.oobCodes.find(entry=>entry.email===ownerEmail);
  const changed=randomUUID();
  await confirmPasswordReset(ownerClient,reset.oobCode,changed);
  await assert.rejects(signInWithEmailAndPassword(ownerClient,ownerEmail,password));
  const ownerUser=(await signInWithEmailAndPassword(ownerClient,ownerEmail,changed)).user;
  console.log("PASS: local owner password reset and login, old password rejected");
  const ownerToken=await ownerUser.getIdToken();
  const operation=async(action,args={},bearer=ownerToken,handler=manage)=>{
    const r=await handler(new Request("http://localhost/api/admin/rewards",{method:"POST",
      headers:{Authorization:"Bearer "+bearer},body:JSON.stringify({action,uid,email:user.email,plan:"basic",months:12,...args})}));
    return r.json();
  };
  const env={...process.env,NODE_ENV:"development",OWNER_READ_ONLY:"false",REWARDS_OWNER_UID:ownerUid,REWARDS_ENABLED:"false"};
  const local=load("app/api/admin/rewards/route.ts",{"@/lib/regional-pricing":pricing,"@/lib/plans":{...load("lib/plans.ts"),useServerPlans:false},"@/lib/firebase-admin.mjs":{adminApp}},env).POST;
  const runLocal=(action,args={},bearer=ownerToken)=>operation(action,args,bearer,local);
  assert((await runLocal("issue",{},token)).error);
  const preview=await runLocal("overview");
  const original=(await runLocal("pricing")).catalog;
  const catalog={...original,prices:{IN:{basic:12900,basicYear:89500},US:{three:249}},message:"Offer"};
  assert((await runLocal("savePricing",{catalog},token)).error);
  assert((await runLocal("savePricing",{catalog:{...catalog,prices:{IN:{day:-1}}}})).error);
  const published=(await runLocal("savePricing",{catalog})).catalog;
  assert.equal(published.version,original.version+1);
  assert.deepEqual(await (await fetchPrices()).json(),published);
  assert((await runLocal("savePricing",{catalog})).error);
  assert((await runLocal("savePricing",{catalog:{...original,version:published.version}})).catalog);
  console.log("PASS: price edits, public view, restoration, owner gate, validation and stale writes");
  assert(preview.staging && preview.active && !preview.readOnly);
  assert((await runLocal("issue")).code);
  const example=(await runLocal("lookup")).codes.find(g=>g.status==="Available");
  assert((await runLocal("revoke",{id:example.id})).revoked);
  assert((await runLocal("spinSetting",{paused:true})).paused);
  env.OWNER_READ_ONLY="true";
  assert((await runLocal("issue")).error);
  env.OWNER_READ_ONLY="false";
  env.NODE_ENV="production";
  assert((await runLocal("issue")).error);
  console.log("PASS: local owner controls, non-owner denial, read-only and production locks");
  assert((await operation("issue",{},token)).error);
  assert((await operation("session",{},token)).error);
  assert((await operation("overview",{},token)).error);
  assert((await operation("session")).owner);
  assert((await operation("spinSetting",{paused:true},token)).error);
  assert((await operation("spinSetting",{paused:true})).paused);
  assert((await call("spin")).error);
  assert.equal((await call("status")).spun,false);
  assert.equal((await operation("spinSetting",{paused:false})).paused,false);
  assert.deepEqual(await call("spin"),await call("spin"));
  const overview=await operation("overview");
  assert(overview.stats["Spins used"]>=1);
  assert(!overview.paused);
  console.log("PASS: verified owner gate, restricted metrics, pause and resume without consuming a spin");
  assert((await operation("issue",{months:3})).error);
  const unused=await operation("issue");
  assert(unused.code);
  const ref=(await operation("lookup")).codes.find(g=>g.source==="quiz" && g.status==="Available");
  assert.equal(ref.status,"Available");
  assert((await operation("revoke",{id:ref.id})).revoked);
  assert((await call("redeem",{code:unused.code})).error);
  const {code}=await operation("issue");
  assert(code);
  assert((await operation("spinSetting",{paused:true})).paused);
  assert((await call("redeem",{code})).message);
  assert.equal((await operation("spinSetting",{paused:false})).paused,false);
  assert.equal((await call("status")).usage.available,49);
  const claimed=(await operation("lookup")).codes.find(g=>g.status==="Redeemed");
  assert(claimed);
  assert((await operation("revoke",{id:claimed.id})).error);
  const {invite}=await call("invite");
  const friend=async(action,args={})=>(await POST(new Request("http://localhost/api/membership",{
    method:"POST",headers:{Authorization:"Bearer "+ownerToken},body:JSON.stringify({action,...args})}))).json();
  assert((await friend("join",{code:invite})).joined);
  const job={id:id(),files:[file],hours:24,printLimit:1,pin:null,blur:false};
  assert((await friend("publish",job)).id);
  assert((await friend("publish",job)).id);
  assert.equal((await friend("status")).usage.bonus,1);
  assert.equal((await operation("lookup")).referrals,1);
  assert.equal((await call("status")).usage.bonus,1);
  await ownerClient.signOut();
  console.log("PASS: owner permissions, issue, revoke, redeemed history and duplicate referral handling");
  assert((await publish(20)).id);
  assert.equal((await getDoc(doc(store,"memberships",uid))).data().used,1);
  assert((await publish(21)).error);
  assert.deepEqual(await call("spin"),await call("spin"));
  console.log("PASS: emulator sign-in, client permissions, free quota race, annual redemption, premium limits, repeat spin");
  }
} finally {
  await client.signOut();
  await terminate(store);
  await db.terminate();
}
