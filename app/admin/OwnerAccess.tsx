"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { getApps, initializeApp } from "firebase/app";
import {
  type User, initializeAuth, getAuth, browserSessionPersistence,
  connectAuthEmulator, onIdTokenChanged, signInWithEmailAndPassword,
  sendPasswordResetEmail, signOut, GoogleAuthProvider, signInWithPopup,
  browserPopupRedirectResolver
} from "firebase/auth";
import { app, startAppCheck, appCheckHeaders } from "@/lib/firebase";

const endpoint="/api/admin/rewards";
const field="w-full rounded-xl border border-zinc-300 bg-transparent px-4 py-3 dark:border-zinc-700";
function ownerAuth(){
  const name="safelyprint-owner";
  const existing=getApps().find(a=>a.name===name);
  if(existing)return getAuth(existing);
  const ownerApp=initializeApp(app.options,name);
  startAppCheck(ownerApp);
  const auth=initializeAuth(ownerApp,{
    persistence:browserSessionPersistence,popupRedirectResolver:browserPopupRedirectResolver
  });
  if(process.env.NEXT_PUBLIC_FIREBASE_EMULATORS==="true")
    connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
  return auth;
}

export async function ownerRequest(user:User,body:Record<string,unknown>){
  const response=await fetch(endpoint,{method:"POST",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
    headers:{...await appCheckHeaders(),Authorization:"Bearer "+await user.getIdToken(),"Content-Type":"application/json"},
    body:JSON.stringify(body)});
  if((response.status===401||response.status===403) && ownerAuth().currentUser===user)await signOut(ownerAuth());
  if(response.status===429 && !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Too many requests. Please wait a minute and try again.");
  const result=await response.json();
  if(!response.ok) throw Error(result.error||"Unable to verify access.");
  return result;
}

export default function OwnerAccess({children}:{children:(user:User)=>ReactNode}){
  const [user,setUser]=useState<User|null>(null);
  const [ready,setReady]=useState<boolean|null>(null);
  const [busy,setBusy]=useState(false);
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [reset,setReset]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    let active=true, sequence=0;
    let unsubscribe: (()=>void)|undefined;
    fetch(endpoint,{cache:"no-store"}).then(r=>r.json()).then(({configured})=>{
      if(!active)return;
      setReady(configured===true);
      if(!configured)return;
      const auth=ownerAuth();
      unsubscribe=onIdTokenChanged(auth,async candidate=>{
        const attempt=++sequence;
        if(!candidate){setUser(null);setBusy(false);return}
        setUser(previous=>previous?.uid===candidate.uid?previous:null);
        setBusy(true);
        try{
          await ownerRequest(candidate,{action:"session"});
          if(active && attempt===sequence){setUser(candidate);setMessage("");setPassword("");}
        }catch{
          if(active){setUser(null);setMessage("This session could not be verified as the site owner.")}
        }finally{if(active && attempt===sequence)setBusy(false)}
      });
    }).catch(()=>{if(active)setReady(false)});
    return ()=>{active=false;unsubscribe?.()};
  },[]);
  useEffect(()=>{
    if(!user)return;
    function recheck(){
      if(document.hidden||!user)return;
      void ownerRequest(user,{action:"session"}).catch(()=>{
        if(ownerAuth().currentUser?.uid===user.uid){
          setUser(null);
          setMessage("Could not confirm owner access. Sign in again.");
          void signOut(ownerAuth());
        }
      });
    }
    window.addEventListener("focus",recheck);
    return ()=>window.removeEventListener("focus",recheck);
  },[user]);
  async function submit(e:FormEvent){
    e.preventDefault();
    if(!ready || busy)return;
    setBusy(true);setMessage("");
    try{
      if(reset){
        await sendPasswordResetEmail(ownerAuth(),email.trim());
        setMessage("If the account is registered, check your inbox for a password reset link.");
      }else{
        await signInWithEmailAndPassword(ownerAuth(),email.trim(),password);
      }
    }catch{
      setMessage(reset?"If the account is registered, check your inbox for a password reset link.":"Could not sign in. Check your email and password.");
    }finally{setPassword("");setBusy(false)}
  }
  if(user)return <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-white">
    <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Link href="/" className="flex items-center gap-3 font-bold"><i className="ri-printer-line grid size-9 place-items-center rounded-xl bg-blue-600 text-xl text-white"/>SafelyPrint <span className="rounded-md bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">Admin</span></Link>
        <div className="flex flex-wrap items-center gap-4 text-sm"><span className="hidden sm:inline"><i className="ri-shield-check-line mr-1 text-emerald-600"/>{user.email}</span>
          <button className="cursor-pointer font-semibold text-blue-600 dark:text-blue-400" onClick={()=>signOut(ownerAuth())}>Sign out</button>
        </div>
      </div>
    </header>
    {children(user)}
  </div>;
  return <main className="grid min-h-screen place-items-center bg-zinc-50 px-5 py-12 text-zinc-900 dark:bg-zinc-950 dark:text-white">
    <section className="w-full max-w-md space-y-5 rounded-3xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 md:p-9">
      <Link href="/" className="flex items-center gap-2 text-lg font-bold text-blue-600 dark:text-blue-400"><i className="ri-printer-line text-2xl"/> SafelyPrint</Link>
      <h1 className="text-3xl font-bold tracking-tight">{reset?"Reset owner password":"Owner sign-in"}</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">{reset?"Enter your registered email to receive a reset link. This changes the password for the same Firebase account on the website and app.":"Only the verified owner account can open the dashboard."}</p>
      {ready===false && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Owner access is locked until the server is configured. Sign-in and reset emails are disabled.</p>}
      {!reset && <button className="w-full cursor-pointer rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={!ready||busy} onClick={async()=>{
        setBusy(true);setMessage("");
        try{await signInWithPopup(ownerAuth(),new GoogleAuthProvider())}
        catch{setMessage("Google sign-in did not complete.")}
        finally{setBusy(false)}
      }}><i className="ri-google-fill mr-2"/>Continue with Google</button>}
      {!reset && <p className="text-center text-xs text-zinc-500">Or use your email and password</p>}
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1 text-sm"><span>Email address</span><input required type="email" autoComplete="username" className={field} disabled={!ready||busy} value={email} onChange={e=>setEmail(e.target.value)}/></label>
        {!reset && <label className="block space-y-1 text-sm"><span>Password</span><input required type="password" autoComplete="current-password" className={field} disabled={!ready||busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>}
        <button disabled={!ready||busy} className={field+" cursor-pointer font-semibold disabled:opacity-50"}>{busy?"Please wait…":reset?"Send reset link":"Sign in"}</button>
      </form>
      <button className="cursor-pointer text-sm font-semibold text-blue-600 dark:text-blue-400" onClick={()=>{setReset(!reset);setMessage("");setPassword("")}}>{reset?"Back to sign-in":"Forgot password?"}</button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  </main>
}
