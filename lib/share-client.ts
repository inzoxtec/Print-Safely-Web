import { appCheckHeaders } from "@/lib/firebase";
import type {User} from "firebase/auth";
export class PinRetryError extends Error {
  constructor(message:string,readonly seconds:number){super(message)}
}

export async function share(action:string,fields:Record<string,unknown>,user?:User,signal?:AbortSignal){
  const headers:Record<string,string>={"Content-Type":"application/json"};
  if(user)Object.assign(headers,await appCheckHeaders());
  if(user)headers.Authorization="Bearer "+await user.getIdToken();
  const response=await fetch("/api/shares",{method:"POST",headers,cache:"no-store",keepalive:action==="finish",redirect:"error",
    referrerPolicy:"no-referrer",signal,body:JSON.stringify({...fields,action})});
  if(response.status===429 && !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("Too many requests. Please wait a minute and try again.");
  const result=await response.json();
  if(action==="open" && response.status===429){
    const seconds=Number(response.headers.get("Retry-After"));
    if(Number.isSafeInteger(seconds) && seconds>0)throw new PinRetryError(result.error,seconds);
  }
  if(!response.ok)throw Error(result.error||"Document service unavailable.");
  return result;
}
