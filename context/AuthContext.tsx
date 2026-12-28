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
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

import { useServerPlans, allowance, type Access } from "@/lib/plans";

interface AuthContextType {
  usage: ReturnType<typeof allowance>;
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
  const [access,setAccess] = useState<Access>({});
  const [now,setNow] = useState(Date.now);
  const [loading,setLoading] = useState(true);
  const usage = allowance(access,now);
  const [legacyPremium,setLegacyPremium]=useState(false);
  const isPremium = useServerPlans ? usage.plan !== "free" : legacyPremium;

  useEffect(() => {
    const timer = setTimeout(()=>setNow(Date.now()),Math.max(1,Math.min(usage.reset-Date.now()+5,2147483647)));
    return ()=>clearTimeout(timer);
  },[usage.reset,now]);

  useEffect(()=>{
    let stop: (()=>void) | undefined;
    const unsubscribe = onAuthStateChanged(auth,currentUser=>{
      stop?.();
      setUser(currentUser);
      setAccess({});
      setLegacyPremium(false);
      setLoading(!!currentUser);
      if (!currentUser) return;
      stop = onSnapshot(doc(db,useServerPlans ? "memberships" : "users",currentUser.uid),snap=>{
        setNow(Date.now());
        const data=snap.data() ?? {};
        if (useServerPlans) setAccess(data);
        else setLegacyPremium(Boolean(data.isPremium || ["premium","starter","pro","advanced"].includes(data.plan)));
        setLoading(false);
      },()=>setLoading(false));
    });
    return ()=>{stop?.();unsubscribe()};
  },[]);

  const logout = async () => {
    await signOut(auth);
  };

  const sendResetEmail = async (email: string) => {
    const actionCodeSettings = {
      url: `${window.location.origin}/reset-password`,
      handleCodeInApp: true,
    };
    await sendPasswordResetEmail(auth, email, actionCodeSettings);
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