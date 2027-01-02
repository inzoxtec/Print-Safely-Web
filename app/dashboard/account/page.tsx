// app/dashboard/account/page.tsx
"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  sendPasswordResetEmail, sendEmailVerification, type User,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  GoogleAuthProvider,
  reauthenticateWithPopup,
} from "firebase/auth";
import {share} from "@/lib/share-client";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";

function EmailVerification({user}:{user:User}){
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [cooldown,setCooldown]=useState(false);
  useEffect(()=>{
    if(!cooldown)return;
    const timer=setTimeout(()=>setCooldown(false),60000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  if(user.emailVerified || !user.email)return null;
  async function verify(send:boolean){
    if(busy || (send && cooldown))return;
    setBusy(true);
    try{
      await user.reload();
      if(auth.currentUser?.uid!==user.uid)return;
      if(user.emailVerified){
        await user.getIdToken(true);
        window.location.reload();
        return;
      }
      if(send){
        await sendEmailVerification(user);
        setCooldown(true);
        setNotice("Check your inbox and spam folder. Open the link, then return here to check verification.");
      }else setNotice("Your email is still unverified. Open the latest verification link and try again.");
    }catch{setNotice("Could not verify your email right now. Try again later.")}
    finally{setBusy(false)}
  }
  return <div className="space-y-3 rounded-xl border border-amber-300 p-4 text-sm">
    <p>Verify your email to use rewards and referrals.</p>
    <div className="flex flex-wrap gap-4 font-semibold text-blue-600 dark:text-blue-400">
      <button type="button" disabled={busy||cooldown} className="disabled:opacity-50" onClick={()=>verify(true)}>Send verification email</button>
      <button type="button" disabled={busy} onClick={()=>verify(false)}>Check verification</button>
    </div>
    <p role="status">{notice}</p>
  </div>;
}

export default function AccountPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  // Sidebar states
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [resetBusy,setResetBusy]=useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");

  // Modal / Confirmation States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [confirmInput, setConfirmInput] = useState("");
  const [deleting, setDeleting] = useState(false);

  const isPasswordUser = user?.providerData.some((p) => p.providerId === "password");

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
    }
  }, [user, authLoading, router]);

  const handlePasswordReset = async () => {
    if (!user || !user.email || resetBusy || resetSent) return;
    setResetBusy(true);
    setError("");
    setResetSent(false);

    try {
      await sendPasswordResetEmail(auth, user.email);
      setResetSent(true);
    } catch {
      setError("Unable to request a reset. Try again later.");
    } finally {setResetBusy(false)}
  };

  const handleDeleteAccount = async () => {
    if (!user) return;
    if (confirmInput.trim().toUpperCase() !== "DELETE") {
      setDeleteError("Please type DELETE to confirm account removal.");
      return;
    }

    if (isPasswordUser && !passwordInput) {
      setDeleteError("Please enter your current password to authorize account deletion.");
      return;
    }

    setDeleting(true);
    setDeleteError("");

    try {
      if(auth.currentUser?.uid!==user.uid)throw Error("Sign in again before deleting your account.");

      // 1. Re-authenticate to ensure Firebase Auth deletes the user record permanently
      if (isPasswordUser) {
        if (!user.email) throw new Error("User email not found.");
        const credential = EmailAuthProvider.credential(user.email, passwordInput);
        await reauthenticateWithCredential(user, credential);
      } else {
        // Google auth reauthentication
        const googleProvider = new GoogleAuthProvider();
        await reauthenticateWithPopup(user, googleProvider);
      }

      await user.getIdToken(true);
      await share("eraseAccount",{},user);

      // The server confirms cleanup before authentication is removed.
      await deleteUser(user);

      // Redirect to home page
      router.push("/?account_deleted=true");
    } catch (err: any) {
      setPasswordInput("");
      if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
        setDeleteError("Incorrect password. Please enter your correct current password.");
      } else if (err.code === "auth/popup-closed-by-user") {
        setDeleteError("Google authentication popup was closed. Please try again.");
      } else {
        setDeleteError(err.code ? "Deletion could not finish. Sign in again and retry or contact support." : err.message || "Deletion could not finish. Contact support.");
      }
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="animate-spin h-10 w-10 text-blue-600 dark:text-blue-500 rounded-full border-4 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[#f5f7fb] text-slate-950 dark:bg-zinc-950 dark:text-white">
      <Sidebar 
        userEmail={user ? user.email : ""}
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div className="min-w-0 flex-1">
        <Header 
          title="Account & security"
          onMenuClick={() => setIsSidebarOpen(true)}
        />

        <div className="mx-auto max-w-[1300px] space-y-6 px-4 pt-6 pb-20 sm:px-7 lg:pt-8 xl:px-10">
          <div><h1 className="text-3xl font-bold tracking-tight">Account &amp; security</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">Manage your profile, sign-in and email verification.</p></div>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-full bg-indigo-100 text-2xl font-bold uppercase text-indigo-700">{(user.displayName||user.email||"A").slice(0,1)}</span>
                <div className="min-w-0"><h2 className="break-words text-xl font-semibold">{user.displayName||user.email?.split("@")[0]||"Profile"}</h2>
                  <p className="break-all text-sm text-slate-500 dark:text-zinc-400">{user.email}</p></div>
              </div>
              <dl className="space-y-4 border-t border-slate-100 pt-5 text-sm dark:border-zinc-800">
                <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-500 dark:text-zinc-400">Email status</dt><dd className={user.emailVerified?"font-semibold text-emerald-600":"font-semibold text-amber-600"}>{user.emailVerified?"Verified":"Verification pending"}</dd></div>
                <div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-500 dark:text-zinc-400">Sign-in method</dt><dd>{user.providerData.map(p=>p.providerId==="password"?"Email and password":p.providerId==="google.com"?"Google":p.providerId).join(", ")}</dd></div>
                {user.metadata.creationTime&&<div className="flex flex-wrap justify-between gap-2"><dt className="text-slate-500 dark:text-zinc-400">Member since</dt><dd>{new Date(user.metadata.creationTime).toLocaleDateString(undefined,{day:"numeric",month:"long",year:"numeric"})}</dd></div>}
              </dl>
            </section>
            {/* Sign-in security Card */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-2xl space-y-6 shadow-sm">
              <div className="space-y-1">
                <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                  <i className="ri-lock-password-line text-blue-600 dark:text-blue-500 text-lg"></i> Sign-in security
                </h3>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Request a password reset link by email.
                </p>
              </div>

              {user && <EmailVerification key={user.uid} user={user}/>}
              {resetSent && (
                <div className="p-3 text-xs bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 rounded-xl">
                  Success! An email reset link has been sent to your inbox.
                </div>
              )}

              {error && (
                <div className="p-3 text-xs bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 rounded-xl">
                  {error}
                </div>
              )}

              <button
                onClick={handlePasswordReset} disabled={resetBusy||resetSent}
                className="px-5 py-2.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-white font-bold rounded-xl text-xs border border-zinc-300 dark:border-zinc-700 transition cursor-pointer flex items-center gap-1.5"
              >
                <i className="ri-mail-send-line"></i> Send Password Reset Email
              </button>
            </div>

            {/* Account deletion - Delete Account Card */}
            <div className="lg:col-span-2 sm:flex sm:items-center sm:justify-between sm:gap-5 bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 p-6 rounded-2xl space-y-4 shadow-sm">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-red-600 dark:text-red-400 uppercase tracking-wider flex items-center gap-2">
                  <i className="ri-delete-bin-line text-lg"></i> Account deletion
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Permanently delete your account, saved print shop profile, and all active print links. This action cannot be undone.
                </p>
              </div>

              <button
                onClick={() => {
                  setShowDeleteModal(true);
                  setPasswordInput("");
                  setConfirmInput("");
                  setDeleteError("");
                }}
                className="px-5 py-2.5 shrink-0 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs shadow transition cursor-pointer flex items-center gap-2"
              >
                <i className="ri-delete-bin-line"></i> Delete Account
              </button>
            </div>

          </div>
        </div>
      </div>

      {/* Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 md:p-8 max-w-md w-full space-y-5 shadow-2xl">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <div className="h-12 w-12 bg-red-100 dark:bg-red-950/60 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0">
                <i className="ri-error-warning-line"></i>
              </div>
              <div>
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white">Delete Account Permanently</h3>
                <p className="text-xs text-zinc-500">You will lose access to your account.</p>
              </div>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              This removes your sign-in, profile, shop listing and current website shares. Older uploads may require support. Membership, reward and audit records are handled separately.
            </p>

            {isPasswordUser && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Current Password
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Type <span className="text-red-600 dark:text-red-400">DELETE</span> to confirm:
              </label>
              <input
                type="text"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder="DELETE"
                className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-white text-xs outline-none focus:ring-2 focus:ring-red-500/20"
              />
            </div>

            {deleteError && (
              <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-xl">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {setPasswordInput("");setConfirmInput("");setShowDeleteModal(false)}}
                disabled={deleting}
                className="px-4 py-2.5 text-xs font-bold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={deleting || confirmInput.trim().toUpperCase() !== "DELETE" || (isPasswordUser && !passwordInput)}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-2 cursor-pointer"
              >
                {deleting ? (
                  <>
                    <div className="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <i className="ri-delete-bin-line"></i>
                    <span>Permanently Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
