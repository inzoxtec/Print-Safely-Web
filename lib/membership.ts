import { appCheckHeaders } from "@/lib/firebase";
import type { User } from "firebase/auth";
export async function membership(user: User, action: string, data: Record<string,unknown> = {}) {
  const response = await fetch("/api/membership", {
    method:"POST",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",headers:{...await appCheckHeaders(),"Content-Type":"application/json",Authorization:"Bearer "+await user.getIdToken()},
    body: JSON.stringify({ action,...data })
  });
  if(response.status===429 && !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Too many requests. Please wait a minute and try again.");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Service unavailable. Please try again.");
  if(action==="publish"||action==="redeem")window.dispatchEvent(new Event("membership-changed"));
  return result;
}
