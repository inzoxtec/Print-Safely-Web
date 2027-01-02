"use client";

import {useEffect,useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {AuthProvider} from "@/context/AuthContext";
import {pageZone} from "@/lib/page-zone";

// A client-side transition retains scripts and CSP from the original HTML.
// Do not mount a different zone until the browser has fetched its own document.
export default function ScriptBoundary({children}:{children:ReactNode}){
  const zone=pageZone(usePathname());
  const [initial]=useState(zone);
  useEffect(()=>{
    if(initial!==zone)window.location.reload();
  },[initial,zone]);
  if(initial!==zone)return null;
  if(zone==="viewer")return <>{children}</>;
  return <AuthProvider>{children}</AuthProvider>;
}
