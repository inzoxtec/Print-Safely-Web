// app/dashboard/billing/page.tsx
"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";

import { plans, useServerPlans } from "@/lib/plans";

export default function BillingPage() {
  const { user, isPremium, usage, loading: authLoading } = useAuth();
  const router = useRouter();

  // Sidebar layout states
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
    }
  }, [user, authLoading, router]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="animate-spin h-10 w-10 text-blue-600 dark:text-blue-500 rounded-full border-4 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-white flex flex-col md:flex-row overflow-hidden transition-colors duration-300">
      <Sidebar 
        userEmail={user ? user.email : ""}
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col overflow-hidden">
        <Header 
          title="Billing Overview"
          onMenuClick={() => setIsSidebarOpen(true)}
        />

        <div className="flex-1 p-6 md:p-8 overflow-auto space-y-6">
          <section className="rounded-3xl bg-blue-700 p-7 text-white">
            <h2 className="text-2xl font-bold">{useServerPlans ? plans[usage.plan].name : isPremium ? "Premium" : "Free"}</h2>
            <p className="my-3">{useServerPlans ? <>{usage.remaining} of {plans[usage.plan].links} links remaining · {usage.bonus} bonus · {usage.files} files per link</> : (isPremium ? 20 : 5)+" files per link"}</p>
            {useServerPlans && <p className="text-sm">Allowance ends or refreshes on {new Date(usage.reset).toLocaleString()}</p>}
            <div className="mt-5 flex flex-wrap gap-4 font-semibold underline">
              <Link href="/pricing">Compare plans</Link>
              <Link href="/rewards">Rewards and codes</Link>
            </div>
          </section>
          <section className="rounded-2xl border border-zinc-300 p-6 dark:border-zinc-700">
            <h2 className="font-bold">Payment history</h2>
            <p className="mt-2 text-sm">Online checkout is not available yet.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
