"use client";
import {useAuth} from "@/context/AuthContext";
import {plans} from "@/lib/plans";

export default function ProBadge(){
  const {user,isPremium,usage}=useAuth();
  if(!user||!isPremium)return null;
  return <span title={plans[usage.plan].name+" access"} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-gradient-to-br from-indigo-600 to-blue-600 px-2 py-1 text-[10px] leading-3 font-bold tracking-wider text-white"><i className="ri-vip-crown-fill text-xs leading-3 text-amber-200"/>PRO</span>;
}
