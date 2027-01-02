import { annualMonthsCharged, plans, type PlanLimits, type Plan } from "./plans";

// Fixed introductory prices in local minor units. Recheck before enabling payments.
// Day passes rounded up from the 2026-12-28 USD reference snapshot.
const markets: Record<string, readonly [string, number]> = {
  IN: ["INR", 900], US: ["USD", 100], GB: ["GBP", 79], CA: ["CAD", 145],
  AU: ["AUD", 155], AE: ["AED", 375], SG: ["SGD", 130], NZ: ["NZD", 190],
  JP: ["JPY", 165], KR: ["KRW", 1350], HK: ["HKD", 800], CH: ["CHF", 90],
  ZA: ["ZAR", 1800], MY: ["MYR", 420], PH: ["PHP", 6500], BR: ["BRL", 570],
  SA: ["SAR", 375], MX: ["MXN", 2000], ID: ["IDR", 1850000], BD: ["BDT", 12600],
  NP: ["NPR", 15000], PK: ["PKR", 28000], LK: ["LKR", 33500], TH: ["THB", 3500],
  NG: ["NGN", 140000],
};
for (const country of "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ")) {
  markets[country] = ["EUR", 95];
}

export type Market = { unavailable?:boolean; catalog?: Catalog; country: string | null; currency: string; day: number };
export type RegionContext = { geo?: { country?: { code?: string } } };

export function marketFor(context?: RegionContext): Market {
  const code = context?.geo?.country?.code;
  const country = code && /^[A-Z]{2}$/.test(code) && !["XX","ZZ"].includes(code) ? code : null;
  const [currency, day] = (country && markets[country]) || markets.US;
  return { country, currency, day };
}

const introductoryCents: Record<Plan,number> = {
  free: 0, day: 100, three: 199, week: 399, basic: 500, platinum: 1000, gold: 1500,
};
export const unitSize = (currency:string) => ["JPY","KRW"].includes(currency) ? 1 : 100;

export function amountMinor(market: Market, plan: Plan, yearly = false) {
  const unit = unitSize(market.currency);
  const raw = market.day * introductoryCents[plan] / (100 * unit);
  const local = plan === "day" ? Math.ceil(raw) : Math.round(raw);
  const amount = market.country === "IN" ? plans[plan].price * unit
    : market.currency === "USD" ? introductoryCents[plan] : local * unit;
  const rates=market.catalog?.prices[market.country && Object.hasOwn(markets,market.country) ? market.country : "US"];
  const base=rates?.[plan] ?? amount;
  return yearly && !plans[plan].days ? rates?.[plan+"Year"] ?? base * annualMonthsCharged : base;
}

export function displayAmount(market: Market, minor: number) {
  const unit = unitSize(market.currency);
  const digits = unit === 1 ? 0 : 2;
  return new Intl.NumberFormat(market.country === "IN" ? "en-IN" : "en-US", {
    style:"currency", currency:market.currency,
    minimumFractionDigits:minor % unit === 0 ? 0 : digits, maximumFractionDigits:digits,
  }).format(minor / unit);
}

// For server-side order creation only. Pass the gateway-verified billing country,
// never a browser-supplied country, currency, amount or previous display quote.
export function billingQuote(context: RegionContext, verifiedCountry: string | null,
                             plan: Plan, yearly: boolean, catalog?:Catalog) {
  const market = marketFor(context);
  if (!market.country || market.country !== verifiedCountry)
    throw Error("Billing country could not be verified for this location.");
  if (catalog?.hidden?.includes(plan+(yearly?"Year":"")) || !Object.hasOwn(plans,plan) || plan === "free" || (yearly && plans[plan].days))
    throw Error("Invalid paid plan.");
  return { country:market.country, currency:market.currency, amount:amountMinor({...market,catalog},plan,yearly) };
}

export const regions=Object.keys(markets);
export type Catalog = {
  version:number;
  prices:Record<string,Record<string,number>>;
  message:string;
  featured:Plan[];
  hidden?:string[];
  limits?:PlanLimits;
};
export const defaults:Catalog={version:0,prices:{},message:"",featured:["three","platinum","platinum"]};
export const priceKeys=["day","three","week","basic","platinum","gold","basicYear","platinumYear","goldYear"];
export function validCatalog(value:unknown):value is Catalog {
  if(!value || typeof value!=="object")return false;
  const c=value as Catalog;
  if(!Number.isSafeInteger(c.version)||c.version<0||typeof c.message!=="string"||c.message.length>120||
    !Array.isArray(c.featured)||c.featured.length!==3||
    !c.featured.every((p,i)=>priceKeys.slice(i?3:0,i?6:3).includes(p))||
    !c.prices||typeof c.prices!=="object"||Array.isArray(c.prices)||
    (c.hidden!==undefined && (!Array.isArray(c.hidden)||c.hidden.length>9||c.hidden.some(k=>!priceKeys.includes(k))))||
    Object.keys(c).some(k=>k!=="limits"&&k!=="hidden"&&!Object.hasOwn(defaults,k)))return false;
  if(c.limits!==undefined){
    if(!c.limits || typeof c.limits!=="object" || Array.isArray(c.limits))return false;
    for(const [key,v] of Object.entries(c.limits)){
      if(!Object.hasOwn(plans,key)||!v||Object.keys(v).length!==2||
        !Number.isInteger(v.files)||v.files<1||v.files>20||!Number.isInteger(v.links)||v.links<1||v.links>10000)return false;
    }
  }
  for(const [region,rates] of Object.entries(c.prices)){
    if(!regions.includes(region)||!rates||typeof rates!=="object"||Array.isArray(rates))return false;
    const market={...marketFor({geo:{country:{code:region}}}),catalog:c};
    for(const [key,n] of Object.entries(rates)){
      if(!priceKeys.includes(key)||!Number.isSafeInteger(n)||n<1||n>999999999)return false;
    }
    for(const plan of ["basic","platinum","gold"] as const)
      if(amountMinor(market,plan,true)>12*amountMinor(market,plan))return false;
  }
  return true;
}
