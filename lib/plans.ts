// Shared website and app keep the original Firestore flow until both clients migrate.
export const useServerPlans = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "true" ||
  process.env.NEXT_PUBLIC_SERVER_PLANS === "true";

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
export type Membership = typeof monthly[number];
export const annualMonthsCharged = 8;
export const annualPrice = (plan: Membership) => plans[plan].price * annualMonthsCharged;
export type Access = { plan?: Plan; start?: number; end?: number; period?: string; used?: number; bonus?: number };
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
export function allowance(data: Access, now: number) {
  const start = data.start ?? 0;
  const end = data.end ?? 0;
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
  const remaining = Math.max(0,plans[plan].links-used);
  const bonus = data.bonus ?? 0;
  return { plan, period, used, remaining, bonus, available: remaining+bonus, reset, files: plans[plan].files };
}
