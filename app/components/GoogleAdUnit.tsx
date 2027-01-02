"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { ADS_CONFIG, canServeAds } from "@/lib/config/ads";
import {pageZone} from "@/lib/page-zone";
import GoogleAdScript from "./GoogleAdScript";

declare global {
  interface Window {
    adsbygoogle?: { push(request: Record<string, never>): unknown };
  }
}

const subscribe = () => () => {};
const liveHost = () => pageZone(window.location.pathname)==="tools" && canServeAds(window.location.hostname);
const serverSnapshot = () => false;

export default function GoogleAdUnit() {
  const live = useSyncExternalStore(subscribe, liveHost, serverSnapshot);
  const ad = useRef<HTMLModElement>(null);
  const requested = useRef(false);

  useEffect(() => {
    const element = ad.current;
    if (!live || !element || requested.current) return;

    function requestAd() {
      if (!element || !element.isConnected || element.clientWidth === 0 ||
          requested.current || element.hasAttribute("data-adsbygoogle-status")) return;
      requested.current = true;
      try {
        window.adsbygoogle ??= [];
        window.adsbygoogle.push({});
      } catch (error) {
        console.warn("Could not request AdSense unit", error);
      }
    }

    requestAd();
    if (requested.current) return;
    const observer = new ResizeObserver(requestAd);
    observer.observe(element);
    return () => observer.disconnect();
  }, [live]);

  return (
    <div className="w-full text-center space-y-2 has-[ins[data-ad-status=unfilled]]:hidden">
      <p className="text-[10px] tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
        Advertisement
      </p>
      {live ? (
        <>
          <GoogleAdScript />
          <ins
            ref={ad}
            className="adsbygoogle"
            style={{ display: "block" }}
            data-ad-client={ADS_CONFIG.client}
            data-ad-slot={ADS_CONFIG.slot}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </>
      ) : (
        <div className="grid min-h-32 lg:min-h-64 place-items-center rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500">
          Ad preview · No live requests
        </div>
      )}
    </div>
  );
}
