// context/AuthContext.tsx
"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { 
  onAuthStateChanged, 
  User, 
  signOut,
  sendPasswordResetEmail,
  confirmPasswordReset,
  GoogleAuthProvider,
  signInWithPopup
} from "firebase/auth";
import {discardForward,scheduleRemoval} from "@/lib/forward-file";
import {membership} from "@/lib/membership";
import { auth } from "@/lib/firebase";

import { allowance } from "@/lib/plans";

interface AuthContextType {
  usage: ReturnType<typeof allowance>;
  planUnavailable:boolean;
  user: User | null;
  isPremium: boolean;
  loading: boolean;
  logout: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resetPasswordConfirm: (code: string, newPassword: string) => Promise<void>;
  loginWithGoogle: () => Promise<User>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [usage,setUsage]=useState(()=>allowance({},Date.now()));
  const [planUnavailable,setPlanUnavailable]=useState(false);
  const [loading,setLoading]=useState(true);
  const isPremium=!planUnavailable && usage.plan!=="free";

  useEffect(()=>{
    let sequence=0;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let signedIn:User|null=null;
    async function refresh(){
      const current=signedIn;
      const request=++sequence;
      clearTimeout(timer);
      if(!current)return;
      try{
        const result=await membership(current,"status");
        if(request!==sequence)return;
        if(!result.usage)throw Error("Plan unavailable");
        setUsage(result.usage);setPlanUnavailable(false);
        timer=setTimeout(refresh,Math.max(5000,Math.min(result.usage.reset-Date.now()+500,2147483647)));
      }catch{
        if(request!==sequence)return;
        setPlanUnavailable(true);
        timer=setTimeout(refresh,60000);
      }finally{
        if(request===sequence)setLoading(false);
      }
    }
    const unsubscribe=onAuthStateChanged(auth,current=>{
      signedIn=current;
      setUser(current);
      setUsage(allowance({},Date.now()));
      setPlanUnavailable(false);
      setLoading(!!current);
      void refresh();
    });
    window.addEventListener("focus",refresh);
    window.addEventListener("membership-changed",refresh);
    return ()=>{
      ++sequence;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("focus",refresh);
      window.removeEventListener("membership-changed",refresh);
    };
  },[]);

  useEffect(()=>scheduleRemoval(),[]);

  const logout = async () => {
    try { discardForward(); } finally { await signOut(auth); }
  };

  const sendResetEmail = async (email: string) => {
    // Firebase handles the email action. A continue URL is not a reset code.
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resetPasswordConfirm = async (code: string, newPassword: string) => {
    await confirmPasswordReset(auth, code, newPassword);
  };

  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    return result.user;
  };

  return (
    <AuthContext.Provider value={{ 
      user,
      isPremium,
      usage,
      planUnavailable,
      loading, 
      logout, 
      sendResetEmail, 
      resetPasswordConfirm,
      loginWithGoogle 
    }}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}