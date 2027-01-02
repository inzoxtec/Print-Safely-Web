// app/components/ToolLayout.tsx
"use client";

import React from "react";
import Header from "./Header";
import Footer from "./Footer";
import ToolAdSidebar from "./ToolAdSidebar";
import BreadcrumbSchema from "./BreadcrumbSchema";

interface BreadcrumbItem {
  name: string;
  url: string;
}

interface ToolLayoutProps {
  children: React.ReactNode;
  breadcrumbs: BreadcrumbItem[];
  className?: string;
}

export default function ToolLayout({
  children,
  breadcrumbs,
  className = "",
}: ToolLayoutProps) {

  return (
    <div className={`min-h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-white flex flex-col justify-between transition-colors duration-300 ${className}`}>
      <Header />

      <div className="flex-1 flex-col lg:flex-row flex w-full max-w-[100vw] justify-center overflow-hidden">
        {/* LEFT SIDEBAR (Upgrade for Free Users / Related Tools for Paid Users) */}
        <ToolAdSidebar position="left" />

        {/* CENTER MAIN WORKSPACE */}
        <main className="min-w-0 w-full lg:flex-1 max-w-4xl p-6 md:p-8 overflow-auto space-y-8">
          <BreadcrumbSchema items={breadcrumbs} />
          {children}
        </main>

        {/* RIGHT SIDEBAR (Ads for Free Users / Related Tools for Paid Users) */}
        <ToolAdSidebar position="right" />
      </div>

      <Footer />
    </div>
  );
}

