import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(file,imports={}) {
  const code = ts.transpileModule(readFileSync(file,"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  const exports={};
  new Function("exports","require",code)(exports,key=>imports[key]);
  return exports;
}
const plans=load("lib/plans.ts");
const pricing=load("lib/regional-pricing.ts",{"./plans":plans});
const market=load("netlify/functions/market.ts",{"../../lib/regional-pricing":pricing}).default;
const ctx=code=>({geo:{country:{code}}});
const {marketFor,amountMinor,displayAmount,billingQuote}=pricing;
const forged=new Request("https://example.org/.netlify/functions/market?country=IN&currency=INR",{
  headers:{"X-Country":"IN","X-NF-Geo":"IN","Accept-Language":"hi-IN"}
});
const response=market(forged,ctx("US"));
assert.match(response.headers.get("cache-control"),/no-store/);
assert.equal((await response.json()).currency,"USD");
assert.equal(market(new Request(forged.url,{method:"POST"}),ctx("IN")).status,405);
assert.equal(marketFor().currency,"USD");
assert.throws(()=>billingQuote({},null,"day",false));
assert.throws(()=>billingQuote(ctx("US"),"IN","day",false));
assert.throws(()=>billingQuote(ctx("IN"),"US","day",false));
assert.throws(()=>billingQuote(ctx("IN"),"IN","week",true));
assert.throws(()=>billingQuote(ctx("IN"),"IN","free",false));
const keys=[...plans.passes,...plans.monthly];
assert.deepEqual(keys.map(p=>amountMinor(marketFor(ctx("IN")),p)),[900,2900,4900,9900,19900,29900]);
assert.deepEqual(keys.map(p=>amountMinor(marketFor(ctx("US")),p)),[100,199,399,500,1000,1500]);
assert.deepEqual(plans.monthly.map(p=>amountMinor(marketFor(ctx("US")),p,true)), [4000,8000,12000]);
const countries="IN US GB AU CA JP DE FR ZA AE SG NZ KR HK CH MY PH BR SA MX ID BD NP PK LK TH NG KE".split(" ");
for(const country of countries){
  const region=marketFor(ctx(country));
  const prices=keys.map(key=>amountMinor(region,key));
  assert(prices.every((n,i)=>!i || n>prices[i-1]),country);
  assert.equal(region.currency==="INR",country==="IN");
  for(const p of keys){
    const quote=billingQuote(ctx(country),country,p,false);
    assert.equal(quote.amount,amountMinor(region,p));
    assert.equal(quote.currency,region.currency);
    if (region.currency!=="USD") assert.equal(quote.amount%(["JPY","KRW"].includes(region.currency)?1:100),0);
    if(plans.monthly.includes(p))assert.equal(amountMinor(region,p,true),8*quote.amount);
  }
  if(["IN","US","AE","GB","CA","DE","JP"].includes(country))
    console.log(country,keys.map(p=>displayAmount(region,amountMinor(region,p))).join(" / "));
}
console.log("Passed pricing, country checks, annual savings and display endpoint tests.");

const catalog={...pricing.defaults,prices:{IN:{basic:12900,basicYear:89500},US:{three:249},JP:{basic:900}}};
assert(pricing.validCatalog(catalog));
assert.equal(billingQuote(ctx("IN"),"IN","basic",true,catalog).amount,89500);
assert.equal(billingQuote(ctx("JP"),"JP","basic",true,catalog).amount,7200);
assert.equal(amountMinor({...marketFor(),catalog},"three"),249);
assert.equal(amountMinor({...marketFor(ctx("DE")),catalog},"three"),200);
for(const prices of [{IN:{free:1}},{US:{three:0}},{JP:{week:1.1}},{GB:{basic:100,basicYear:1201}},{XX:{week:50}}])
  assert(!pricing.validCatalog({...catalog,prices}));
console.log("Passed custom regional prices, overrides and invalid values.");

assert.throws(()=>billingQuote(ctx("IN"),"IN","basic",true,{...catalog,hidden:["basicYear"]}));
