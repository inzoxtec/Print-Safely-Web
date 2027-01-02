import { publicSnapshot } from "@/lib/public-snapshot";
import { getFirestore } from "firebase-admin/firestore";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { defaults, validCatalog } from "@/lib/regional-pricing";

export const runtime="nodejs";
const publicPrices=publicSnapshot(async()=>
  (await getFirestore(adminApp()).doc("siteSettings/pricing").get()).data()??defaults);
export async function GET(){
  const headers={"Cache-Control":"no-store"};
  try {
    if(!process.env.FIREBASE_ADMIN_JSON && !process.env.GOOGLE_APPLICATION_CREDENTIALS &&
      process.env.NEXT_PUBLIC_FIREBASE_EMULATORS!=="true")return Response.json(defaults,{headers});
    const catalog=await publicPrices();
    if(validCatalog(catalog))return Response.json(catalog,{headers});
  } catch {}
  return Response.json({error:"Prices are temporarily unavailable."},{status:503,headers});
}
