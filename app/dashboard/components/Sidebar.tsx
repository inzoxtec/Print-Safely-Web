"use client";
import {useEffect} from "react";
import Link from "next/link";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {useAuth} from "@/context/AuthContext";
import {plans} from "@/lib/plans";

type Props={userEmail:string|null;hasShop?:boolean;isCollapsed:boolean;setIsCollapsed:(v:boolean)=>void;isOpen:boolean;onClose:()=>void};
const groups=[
  {title:"Workspace",items:[
    ["/dashboard","My links","links-line"],
    ["/dashboard?tab=shop","Print shop","store-2-line"],
    ["/rewards","Rewards","gift-line"]
  ]},
  {title:"Settings",items:[
    ["/dashboard/billing","Plan & billing","bank-card-line"],
    ["/dashboard/account","Account & security","shield-user-line"]
  ]}
];
export default function Sidebar({userEmail,isCollapsed,setIsCollapsed,isOpen,onClose}:Props){
  const router=useRouter(),pathname=usePathname(),query=useSearchParams();
  const active=pathname==="/dashboard" && query.get("tab")==="shop"?"/dashboard?tab=shop":pathname;
  const {user,usage,isPremium,planUnavailable,logout}=useAuth();
  const name=user?.displayName||userEmail?.split("@")[0]||"Account";
  const hide=isCollapsed?"md:hidden":"";
  useEffect(()=>{
    if(!isOpen)return;
    const close=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose()};
    document.addEventListener("keydown",close);
    return ()=>document.removeEventListener("keydown",close);
  },[isOpen,onClose]);
  return <>
    {isOpen && <button aria-label="Close navigation" onClick={onClose} className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"/>}
    <aside className={"fixed inset-y-0 left-0 z-50 flex h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-[width,transform] md:sticky md:top-0 md:z-20 md:translate-x-0 dark:border-zinc-800 dark:bg-zinc-900 "+(isOpen?"translate-x-0 ":"-translate-x-full invisible md:visible ")+(isCollapsed?"md:w-20":"md:w-60 xl:w-64")}>
      <div className="flex h-[72px] shrink-0 items-center justify-between px-5">
        <Link href="/" aria-label="SafelyPrint home" className={hide}>
          <img src="/logo-dark.svg" alt="SafelyPrint" className="h-8 dark:hidden"/>
          <img src="/logo-light.svg" alt="SafelyPrint" className="hidden h-8 dark:block"/>
        </Link>
        <button className="p-2 md:hidden" onClick={onClose} aria-label="Close menu"><i className="ri-close-line text-xl"/></button>
        <button onClick={()=>setIsCollapsed(!isCollapsed)} className="hidden size-9 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 md:grid dark:hover:bg-zinc-800" aria-label={isCollapsed?"Expand sidebar":"Collapse sidebar"}><i className={isCollapsed?"ri-menu-unfold-line":"ri-menu-fold-line"}/></button>
      </div>
      <nav className="flex-1 overflow-y-auto p-3.5" aria-label="Dashboard">
        {groups.map(g=><div key={g.title} className="mb-7 space-y-1">
          <p className={"px-3 py-2 text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-zinc-400 "+hide}>{g.title}</p>
          {g.items.map(([path,label,icon])=><Link key={path} href={path} onClick={onClose} title={label} aria-label={label} aria-current={path===active?"page":undefined}
            className={"flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition "+(isCollapsed?"md:justify-center ":"")+(active===path?"bg-blue-50 font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300":"text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800")}>
            <i className={"text-lg ri-"+icon}/><span className={hide}>{label}</span>
          </Link>)}
        </div>)}
      </nav>
      {!planUnavailable && <Link href="/dashboard/billing" onClick={onClose} className={"mx-4 mb-5 rounded-2xl border border-slate-200 p-4 text-xs dark:border-zinc-700 "+hide}>
        <span className="flex items-center justify-between font-semibold"><span>{plans[usage.plan].name} {plans[usage.plan].days?"pass":"plan"}</span><i className={isPremium?"ri-vip-crown-fill text-amber-500":"ri-arrow-right-up-line"}/></span>
        <span className="my-3 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-700"><span className="block h-full rounded-full bg-blue-600" style={{width:Math.min(100,100*usage.used/Math.max(1,usage.links))+"%"}}/></span>
        <span className="text-slate-500 dark:text-zinc-400">{usage.used} of {usage.links} links used</span>
      </Link>}
      <div className={"flex items-center gap-2 border-t border-slate-200 p-4 dark:border-zinc-800 "+(process.env.NEXT_PUBLIC_FIREBASE_EMULATORS==="true"?"mb-16 md:mb-14":"")}>
        <Link href="/dashboard/account" onClick={onClose} className={"flex min-w-0 flex-1 items-center gap-2 "+hide}>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-100 font-semibold uppercase text-indigo-700">{name.slice(0,1)}</span>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">{name}</span><span className="block truncate text-xs text-slate-500 dark:text-zinc-400">{userEmail}</span></span>
        </Link>
        <button className="mx-auto cursor-pointer p-2 text-slate-500 hover:text-red-600" onClick={async()=>{await logout();router.replace("/login")}} title="Sign out" aria-label="Sign out"><i className="ri-logout-box-r-line text-lg"/></button>
      </div>
    </aside>
  </>;
}
