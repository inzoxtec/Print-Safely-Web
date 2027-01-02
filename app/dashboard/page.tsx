// app/dashboard/page.tsx
"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {share} from "@/lib/share-client";
import { useAuth } from "@/context/AuthContext";

// Import modular components
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import LinkManager from "./components/LinkManager";
import ShopManager from "./components/ShopManager";

interface LinkItem {
  docId: string;
  files: Array<{
    name: string;
    type: string;
    totalChunks: number;
  }>;
  createdAt: any;
  expiresAt: any;
  printLimit: number;
  printCount: number;
  status: string;
  pinCode?: string | null;
}

function DashboardContent() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeTab = searchParams.get("tab") === "shop" ? "shop" : "links";

  // Sidebar Layout States
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Links & Shop Data
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
    }
  }, [user, authLoading, router]);

  const fetchUserLinks = async () => {
    if (!user) return;
    setLoading(true);
    setError("");

    try {
      const result=await share("list",{},user);
      setLinks(result.links);
    } catch (err: any) {
      console.error("Dashboard link fetch error:", err);
      setError("Unable to retrieve secure print links. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && activeTab === "links") {
      fetchUserLinks();
    }
  }, [user, activeTab]);

  if (authLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="animate-spin h-10 w-10 text-blue-600 dark:text-blue-500 rounded-full border-4 border-t-transparent" />
      </div>
    );
  }



  return (
    <div className="flex min-h-dvh bg-[#f5f7fb] text-slate-950 dark:bg-zinc-950 dark:text-white">
      
      {/* Sidebar Panel */}
      <Sidebar 
        userEmail={user ? user.email : ""}
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      {/* Content Pane */}
      <div className="min-w-0 flex-1">
        
        {/* Toolbar Header */}
        <Header 
          title={activeTab === "shop" ? "Print shop" : "My links"}
          onMenuClick={() => setIsSidebarOpen(true)}
        />

        {/* Dashboard Main Workspace */}
        <div className="mx-auto max-w-[1300px] space-y-6 px-4 pt-6 pb-20 sm:px-7 lg:pt-8 xl:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">{activeTab==="shop"?"Print shop":"My links"}</h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">{activeTab==="shop"?
                "Manage how customers find your shop in the directory.":"Track openings, check expiry times and revoke access."}</p>
            </div>
            <Link className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold hover:text-blue-600 dark:border-zinc-700 dark:bg-zinc-900" href="/shops">
              <i className="ri-map-pin-2-line text-blue-600"/> Find print shops
            </Link>
          </div>
          {loading && activeTab==="links" && <p role="status" className="text-sm text-slate-500">Refreshing links…</p>}

          {error && (
            <div className="p-4 bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 rounded-xl text-xs">
              {error}
            </div>
          )}

          {activeTab === "links" ? (
            <LinkManager 
              links={links} 
              setLinks={setLinks} 
              refreshList={fetchUserLinks} 
            />
          ) : (
            <ShopManager />
          )}
        </div>

      </div>

    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="animate-spin h-10 w-10 text-blue-600 rounded-full border-4 border-t-transparent" />
      </div>
    }>
      <DashboardContent />
    </Suspense>
  );
}