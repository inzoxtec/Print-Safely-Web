// app/dashboard/components/LinkManager.tsx
"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {useAuth} from "@/context/AuthContext";
import {auth} from "@/lib/firebase";
import {share} from "@/lib/share-client";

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
  protected?: boolean;
}

interface LinkManagerProps {
  links: LinkItem[];
  setLinks: React.Dispatch<React.SetStateAction<LinkItem[]>>;
  refreshList: () => Promise<void>;
}

export default function LinkManager({ links, setLinks, refreshList }: LinkManagerProps) {
  const {usage,planUnavailable}=useAuth();
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "active" | "expired">("all");

  const [clock,setClock]=useState(()=>Date.now());
  React.useEffect(()=>{
    if(!links.length)return;
    const update=()=>setClock(Date.now());
    const now=Date.now();
    const next=links.reduce((delay,link)=>{
      const until=link.expiresAt?.toDate?.().getTime()??new Date(link.expiresAt).getTime();
      return until>now ? Math.min(delay,until-now) : delay;
    },30000);
    const timer=setTimeout(update,next);
    window.addEventListener("focus",update);
    return ()=>{clearTimeout(timer);window.removeEventListener("focus",update)};
  },[clock,links]);

  const handleTerminateLink = async (link: LinkItem) => {
    const confirmWipe = window.confirm(`Revoke access and request cleanup for link: ${link.docId}?`);
    if (!confirmWipe) return;

    setActionLoading(link.docId);
    try {
      if(!auth.currentUser)throw Error("Sign in again.");
      await share("revoke",{id:link.docId},auth.currentUser);
      setLinks((prev) => prev.filter((item) => item.docId !== link.docId));
    } catch {
      alert("Unable to confirm revocation. Refresh the list and check the link status.");
    } finally {
      setActionLoading(null);
    }
  };

  const formatTimeRemaining = (expiresAtData: any, status: string) => {
    if (status === "locked") return "PIN locked";
    if (status === "printed") return "Limit reached";
    const now = new Date(clock);
    const expiresAt = expiresAtData?.toDate ? expiresAtData.toDate() : new Date(expiresAtData);
    if (now >= expiresAt) return "Expired";
    const diffMins = Math.ceil((expiresAt.getTime() - now.getTime()) / 60000);
    if (diffMins < 60) return `${diffMins}m remaining`;
    const diffHours = Math.round(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h remaining`;
    return `${Math.round(diffHours / 24)}d remaining`;
  };

  const getStatusBadge = (link: LinkItem) => {
    const now = new Date(clock);
    const expiresAt = link.expiresAt?.toDate ? link.expiresAt.toDate() : new Date(link.expiresAt);
    if (link.status === "printed" || link.status === "locked") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 rounded-full text-[10px] font-extrabold uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> {link.status==="locked"?"PIN locked":"Limit reached"}
        </span>
      );
    }
    if (now >= expiresAt) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 rounded-full text-[10px] font-extrabold uppercase">
          <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" /> Expired
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 rounded-full text-[10px] font-extrabold uppercase">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> Active
      </span>
    );
  };

  // Stats Calculations
  const activeLinksCount = useMemo(() => {
    return links.filter((l) => {
      const expiresAt = l.expiresAt?.toDate ? l.expiresAt.toDate() : new Date(l.expiresAt);
      return l.status === "active" && new Date(clock) < expiresAt;
    }).length;
  }, [links,clock]);

  const totalPrintsUsed = useMemo(() => {
    return links.reduce((acc, curr) => acc + (curr.printCount || 0), 0);
  }, [links]);

  // Filtered links list
  const filteredLinks = useMemo(() => {
    return links.filter((link) => {
      const now = new Date(clock);
      const expiresAt = link.expiresAt?.toDate ? link.expiresAt.toDate() : new Date(link.expiresAt);
      const isActive = link.status === "active" && now < expiresAt;

      // Filter Tab logic
      if (filterTab === "active" && !isActive) return false;
      if (filterTab === "expired" && isActive) return false;

      // Search Query logic
      if (searchQuery.trim()) {
        const queryLower = searchQuery.toLowerCase().trim();
        const matchesId = link.docId.toLowerCase().includes(queryLower);
        const matchesFile = link.files.some((f) => f.name.toLowerCase().includes(queryLower));
        return matchesId || matchesFile;
      }

      return true;
    });
  }, [links, filterTab, searchQuery,clock]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-5">
        {[
          ["Active links",activeLinksCount,"ri-links-line","bg-emerald-50 text-emerald-700"],
          ["Openings",totalPrintsUsed,"ri-eye-line","bg-indigo-50 text-indigo-600"],
          ["Links remaining",planUnavailable?"—":usage.available,"ri-stack-line","bg-blue-50 text-blue-600"]
        ].map(([label,value,icon,tint],i)=><div key={label} className={"flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/20 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none "+(i===2?"col-span-2 sm:col-auto":"")}>
          <div><p className="text-sm font-medium text-slate-500 dark:text-zinc-400">{label}</p><p className="mt-2 text-3xl font-semibold">{value}</p></div>
          <i className={"grid size-10 place-items-center rounded-xl text-xl "+icon+" "+tint}/>
        </div>)}
      </div>

      {/* Main Links Management Panel */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Panel Header & Control Bar */}
        <div className="p-5 md:p-6 border-b border-zinc-200 dark:border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-zinc-50/50 dark:bg-zinc-900/40">
          <div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white flex items-center gap-2">
              <i className="ri-folder-shield-2-line text-blue-600 dark:text-blue-400"></i>
              Shared links
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Keep the original link or QR code if you need to share it again.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={refreshList}
              className="p-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-xl transition cursor-pointer text-sm"
              title="Refresh Links List"
            >
              <i className="ri-refresh-line"></i>
            </button>
          </div>
        </div>

        {/* Filter Tabs & Search Box */}
        <div className="p-4 md:px-6 md:py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col lg:flex-row items-center justify-between gap-3 bg-white dark:bg-zinc-900">
          {/* Status Filter Tabs */}
          <div className="flex bg-zinc-100 dark:bg-zinc-950 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-bold w-full sm:w-auto">
            <button
              onClick={() => setFilterTab("all")}
              className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                filterTab === "all"
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              All ({links.length})
            </button>
            <button
              onClick={() => setFilterTab("active")}
              className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 ${
                filterTab === "active"
                  ? "bg-white dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Active ({activeLinksCount})
            </button>
            <button
              onClick={() => setFilterTab("expired")}
              className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                filterTab === "expired"
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              }`}
            >
              Inactive ({links.length - activeLinksCount})
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative w-full sm:w-64">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-zinc-400">
              <i className="ri-search-line"></i>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by link ID"
              className="w-full pl-9 pr-3 py-1.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-400 hover:text-zinc-600"
              >
                &times;
              </button>
            )}
          </div>
        </div>

        {/* Links Data Listing */}
        {filteredLinks.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center justify-center gap-3 space-y-1">
            <div className="h-16 w-16 bg-zinc-100 dark:bg-zinc-800 text-zinc-400 rounded-3xl flex items-center justify-center text-3xl">
              <i className="ri-folder-open-line"></i>
            </div>
            <h4 className="text-base font-bold text-zinc-900 dark:text-white mt-2">
              {links.length === 0 ? "No Print Links Created Yet" : "No Matching Links Found"}
            </h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm">
              {links.length === 0
                ? "Generate your first end-to-end encrypted print link to share documents safely with local shop partners."
                : "Try adjusting your search query or switching filter tabs."}
            </p>
            {links.length === 0 && (
              <Link
                href="/upload"
                className="mt-3 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-lg transition"
              >
                <i className="ri-file-shield-line text-sm"></i> Upload & Create Link
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <ul className="divide-y divide-slate-100 xl:hidden dark:divide-zinc-800">
              {filteredLinks.map(link=><li key={link.docId} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><code className="break-all text-xs">{link.docId}</code>{getStatusBadge(link)}</div>
                <p className="text-sm text-slate-500 dark:text-zinc-400">{link.files.length} {link.files.length===1?"file":"files"} · {link.printCount} of {link.printLimit} openings used</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{formatTimeRemaining(link.expiresAt,link.status)}</span>
                  <button onClick={()=>handleTerminateLink(link)} disabled={actionLoading===link.docId} className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700 disabled:opacity-50">{actionLoading===link.docId?"Revoking…":"Revoke"}</button></div>
              </li>)}
            </ul>
            <table className="hidden w-full text-left border-collapse text-xs xl:table">
              <thead>
                <tr className="bg-zinc-50/80 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-400 dark:text-zinc-500 uppercase tracking-wider font-extrabold text-[9px]">
                  <th className="px-6 py-3.5">Link ID</th>
                  <th className="px-6 py-3.5">Files</th>
                  <th className="px-6 py-3.5">Openings</th>
                  <th className="px-6 py-3.5">Expiration</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/50 text-zinc-700 dark:text-zinc-300">
                {filteredLinks.map((link) => {

                  return (
                    <tr key={link.docId} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-950/30 transition-colors">
                      {/* Document Code & Security Pill */}
                      <td className="px-6 py-4 font-mono font-extrabold text-zinc-900 dark:text-zinc-200">
                        <div className="flex items-center gap-2">
                          <span className="bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-lg text-xs tracking-wider">
                            {link.docId}
                          </span>
                        </div>
                        {link.protected && (
                          <span className="inline-flex items-center gap-1 text-[9px] text-amber-600 dark:text-amber-400 font-bold mt-1">
                            <i className="ri-key-2-line"></i> PIN Protected
                          </span>
                        )}
                      </td>

                      {/* Included Files */}
                      <td className="px-6 py-4 max-w-xs">
                        <div className="font-semibold text-zinc-900 dark:text-white truncate" title={link.files.map((f) => f.name).join(", ")}>
                          {link.files.map((f) => f.name).join(", ")}
                        </div>
                        <span className="text-[10px] text-zinc-400 block mt-0.5">
                          {link.files.length} document{link.files.length > 1 ? "s" : ""}
                        </span>
                      </td>

                      {/* Print Counter */}
                      <td className="px-6 py-4">
                        <span className="font-extrabold text-zinc-900 dark:text-white">
                          {link.printCount} / {link.printLimit}
                        </span>
                        <span className="block text-[10px] text-zinc-400 mt-0.5">openings used</span>
                      </td>

                      {/* Time Remaining */}
                      <td className="px-6 py-4 text-zinc-500 dark:text-zinc-400 font-medium">
                        {formatTimeRemaining(link.expiresAt, link.status)}
                      </td>

                      {/* Status Badge */}
                      <td className="px-6 py-4">{getStatusBadge(link)}</td>

                      {/* Action Controls */}
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2.5">

                          <button
                            onClick={() => handleTerminateLink(link)}
                            disabled={actionLoading === link.docId}
                            className="px-3 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 rounded-xl text-[11px] font-bold transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                            title="Revoke link"
                          >
                            <i className="ri-delete-bin-line"></i>
                            <span>{actionLoading === link.docId ? "Revoking..." : "Revoke"}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
