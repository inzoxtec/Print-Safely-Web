// app/dashboard/components/Header.tsx
"use client";

import React, { useState, useEffect } from "react";
import ProBadge from "@/app/components/ProBadge";
import Link from "next/link";

interface HeaderProps {
  title: string;
  onMenuClick: () => void;
}

export default function Header({ title, onMenuClick }: HeaderProps) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mounted, setMounted] = useState(false);

  // Initialize Theme from localStorage or system preference
  useEffect(() => {
    setMounted(true);
    const savedTheme = localStorage.getItem("theme") as "light" | "dark" | null;
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const initialTheme = savedTheme || systemTheme;
    
    setTheme(initialTheme);
    if (initialTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    localStorage.setItem("theme", nextTheme);
    
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  return (
    <header className="sticky top-0 z-10 h-[72px] border-b border-zinc-200 dark:border-zinc-900 bg-white dark:bg-zinc-900/45 backdrop-blur-md px-4 md:px-8 flex items-center justify-between flex-shrink-0 transition-colors duration-300">
      <div className="flex min-w-0 items-center gap-2">
        {/* Mobile menu trigger */}
        <button
          onClick={onMenuClick}
          className="p-2 md:hidden text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-zinc-150 dark:hover:bg-zinc-850 cursor-pointer"
          title="Open Menu"
        >
          <i className="ri-menu-line text-lg"></i>
        </button>

        <h2 className="hidden sm:flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-zinc-200">
          <span className="hidden lg:inline font-normal text-slate-500 dark:text-zinc-400">Workspace</span><i className="ri-arrow-right-s-line hidden lg:inline text-slate-400"/>{title}
        </h2>
      </div>

      <div className="flex items-center gap-2 sm:gap-4">
        <Link href="/pricing" className="text-sm font-semibold hover:text-blue-600">Pricing</Link>
        <ProBadge/>
        {/* Light/Dark Toggle Button */}
        {mounted && (
          <button
            onClick={toggleTheme}
            className="p-2 text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-white rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
            title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
          >
            {theme === "light" ? (
              <i className="ri-moon-line text-base"></i>
            ) : (
              <i className="ri-sun-line text-base"></i>
            )}
          </button>
        )}

        <Link
          href="/upload"
          className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md transition-all cursor-pointer whitespace-nowrap"
        >
          <i className="ri-add-line"/> Create link
        </Link>
      </div>
    </header>
  );
}
