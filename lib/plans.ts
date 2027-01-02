// Website publishing always requires the authenticated quota service.
export const useServerPlans = true;

export const plans = {
  free: { name: "Free", price: 0, files: 5, links: 3, days: 0 },
  day: { name: "1 day", price: 9, files: 10, links: 10, days: 1 },
  three: { name: "3 days", price: 29, files: 15, links: 20, days: 3 },
  week: { name: "7 days", price: 49, files: 20, links: 30, days: 7 },
  basic: { name: "Basic", price: 99, files: 20, links: 49, days: 0 },
  platinum: { name: "Platinum", price: 199, files: 20, links: 99, days: 0 },
  gold: { name: "Gold", price: 299, files: 20, links: 199, days: 0 },
} as const;
export type Plan = keyof typeof plans;
export const passes = ["day","three","week"] as const;
export const monthly = ["basic","platinum","gold"] as const;
export type PaidPlan = Exclude<Plan,"free">;
export type Membership = typeof monthly[number];
export const annualMonthsCharged = 8;
export const annualPrice = (plan: Membership) => plans[plan].price * annualMonthsCharged;
export type Limits={files:number;links:number};
export type PlanLimits=Partial<Record<Plan,Limits>>;
export function limitsFor(plan:Plan,custom?:PlanLimits):Limits{
  const {files,links}=custom?.[plan]??plans[plan];
  return {files,links};
}
export type Access = { grantedLimits?:Limits; plan?: Plan; start?: number; end?: number; period?: string; used?: number; bonus?: number };
export const DAY = 86400000;
const offset = 330 * 60000; // Billing calendar uses India Standard Time.
export function addMonths(start: number, count: number) {
  const d = new Date(start + offset);
  const original = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()+count,1);
  const last = new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(original,last));
  return d.getTime()-offset;
}
export function validGrant(plan:unknown, months:unknown):plan is PaidPlan {
  if(typeof plan!=="string" || plan==="free" || !Object.hasOwn(plans,plan))return false;
  return plans[plan as Plan].days ? months===0 : months===1 || months===12;
}
export function grantTerms(plan:PaidPlan,months:number,start:number,limits?:PlanLimits){
  if(!validGrant(plan,months))throw Error("Invalid membership duration.");
  const days=plans[plan].days;
  return {plan,grantedLimits:limitsFor(plan,limits),start,end:days?start+days*DAY:addMonths(start,months),used:0};
}
export function allowance(data: Access, now: number, custom?:PlanLimits) {
  const start = data.start ?? 0;
  const duration=data.plan && Object.hasOwn(plans,data.plan)?plans[data.plan].days:0;
  const end = duration ? Math.min(data.end??0,start+duration*DAY) : data.end??0;
  const plan = data.plan && Object.hasOwn(plans,data.plan) && start <= now && now < end ? data.plan : "free";
  let since = start;
  let reset = end;
  if (plan === "free") {
    since = Math.floor((now+offset)/DAY)*DAY-offset;
    reset = since+DAY;
  } else if (!plans[plan].days) {
    for (let n = 1; n <= 12; n++) {
      const next = addMonths(start,n);
      if (next > now) { reset = Math.min(next,end); break; }
      since = next;
    }
  }
  const period = plan+"-"+since;
  const used = data.period === period ? data.used ?? 0 : 0;
  const limits=plan==="free"?limitsFor(plan,custom):data.grantedLimits??limitsFor(plan);
  const remaining = Math.max(0,limits.links-used);
  const bonus = data.bonus ?? 0;
  return { plan, endsAt:plan==="free"?null:end, annual:plan!=="free" && !duration && end-start>330*DAY, period, used, remaining, bonus, available: remaining+bonus, reset, files: limits.files, links:limits.links };
}
