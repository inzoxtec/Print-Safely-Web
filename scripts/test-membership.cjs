/* Offline checks. No Firebase connection or real rewards. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
function load(file, deps={}) {
  const js = ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022
  }}).outputText;
  const exports={};
  new Function("exports","require","process",js)(exports,id=>deps[id]??require(id),{env:{
    NEXT_PUBLIC_SERVER_PLANS:"true",FIREBASE_ADMIN_JSON:'{"project_id":"test"}',NEXT_PUBLIC_FIREBASE_PROJECT_ID:"test",REWARDS_ENABLED:"true"
  }});
  return exports;
}
const plans=load("lib/plans.ts");
const {allowance,addMonths,DAY}=plans;
const start=Date.parse("2028-01-31T12:00:00+05:30");
assert.equal(addMonths(start,1),Date.parse("2028-02-29T12:00:00+05:30"));
assert.deepEqual(plans.monthly.map(plans.annualPrice),[792,1592,2392]);
const gold={plan:"gold",start,end:addMonths(start,12)};
const quota=allowance(gold,start);
assert.equal(allowance({...gold,period:quota.period,used:199},start+DAY).available,0);
assert.equal(allowance({...gold,period:quota.period,used:199},quota.reset).available,199);
assert.equal(allowance(gold,gold.end).plan,"free");
assert.equal(allowance({},start).reset,Date.parse("2028-02-01T00:00:00+05:30"));
for (const plan of plans.passes) {
  const pass={plan,start,end:start+DAY*plans.plans[plan].days};
  assert.equal(allowance(pass,pass.end-1).plan,plan);
  assert.equal(allowance(pass,pass.end).plan,"free");
}
const docs=new Map();
const db={collection:name=>({doc:key=>name+"/"+key}),runTransaction:async fn=>fn({
  get:async ref=>({exists:docs.has(ref),data:()=>docs.get(ref)}),
  set:(ref,data)=>docs.set(ref,{...docs.get(ref),...data}),
  create:(ref,data)=>{assert(!docs.has(ref));docs.set(ref,data)},
  update:(ref,data)=>{for(const [k,v] of Object.entries(data)) {
    const d=docs.get(ref);d[k]=typeof v==="function"?v(d[k]??0):v;
  }}
})};
let draws=0;
const {POST}=load("app/api/membership/route.ts",{
  "@/lib/plans":plans,
  "node:crypto":{...require("node:crypto"),randomInt:n=>{assert.equal(n,1000);return draws++}},
  "@/lib/firebase-admin.mjs":{adminApp:()=>({})},
  "firebase-admin/auth":{getAuth:()=>({verifyIdToken:async uid=>({uid,email_verified:true})})},
  "firebase-admin/firestore":{getFirestore:()=>db,FieldValue:{increment:n=>x=>x+n}}
});
const call=async(uid,action,params={})=>(await POST(new Request("http://localhost",{
  method:"POST",headers:{authorization:"Bearer "+uid},body:JSON.stringify({action,...params})
}))).json();
const file={name:"a.pdf",type:"application/pdf",totalChunks:1,keyString:"test",ivString:"test"};
const publish=(uid,index,count)=>call(uid,"publish",{id:String(index).padStart(20,"a"),hours:24,pin:null,
 printLimit:1,files:Array(count).fill(file)});
(async()=>{
  for (const [id,count,links] of [["free",5,3],["day",10,10],["three",15,20],["week",20,30],
      ["basic",20,49],["platinum",20,99],["gold",20,199]]) {
    assert.equal(plans.plans[id].files,count);assert.equal(plans.plans[id].links,links);
  }
  assert((await publish("a",1,6)).error);
  for(const id of [1,1,2,3]) assert((await publish("a",id,5)).id);
  assert((await publish("a",4,1)).error);
  const {invite}=await call("a","invite");
  assert((await call("b","join",{code:invite})).joined);
  assert((await publish("b",5,1)).id);
  assert.equal((await call("a","status")).usage.bonus,1);
  assert.equal((await call("b","status")).usage.bonus,1);
  assert((await call("b","join",{code:invite})).error);
  assert((await publish("b",6,1)).id);
  assert.equal((await call("a","status")).referralCount,1);
  assert.equal((await call("a","status")).usage.bonus,1);
  const mine=(await call("fresh","invite")).invite;
  assert((await call("fresh","join",{code:mine})).error);
  docs.get("memberships/a").referralCount=10;
  assert((await call("late","join",{code:invite})).error);
  assert((await call("a","invite")).error);
  const {prize}=await call("a","spin");
  assert(prize);assert.equal((await call("a","spin")).prize,prize);assert.equal(draws,1);
  assert.equal((await call("b","spin")).prize,null);
  assert((await call("b","redeem",{code:prize})).error);
  assert((await call("a","redeem",{code:prize})).message);
  assert.equal((await call("a","status")).usage.plan,"basic");
  docs.get("memberships/a").end=0;
  assert((await call("a","redeem",{code:prize})).error);
  console.log("Passed pricing, resets, limits, idempotency, referral, spin and redemption checks.");
})().catch(e=>{console.error(e);process.exitCode=1});

const custom={basic:{files:8,links:45},free:{files:3,links:7}};
assert.equal(allowance({},start,custom).links,7);
assert.equal(allowance({...gold,grantedLimits:{files:9,links:41}},start,custom).links,41);
assert.equal(allowance(gold,start,custom).links,199);
