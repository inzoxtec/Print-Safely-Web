"use client";
import {useState,useEffect} from "react";
import {type SiteControls,validSite} from "@/lib/site-controls";
import GoogleAdUnit from "./GoogleAdUnit";

function useDisplay(){
  const [display,setDisplay]=useState<SiteControls>();
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/site",{cache:"no-store",signal:controller.signal})
      .then(r=>r.json()).then(value=>{if(validSite(value))setDisplay(value)}).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  return display;
}
export function Announcement(){
  const display=useDisplay();
  return display?.announcement?<div className="break-words bg-blue-700 px-6 py-3 text-center text-sm font-medium text-white">{display.announcement}</div>:null;
}
export function ToolPlacement(){
  const display=useDisplay();
  return display?.ads?<aside className="w-full shrink-0 px-4 py-8 lg:w-80"><GoogleAdUnit/></aside>:null;
}
