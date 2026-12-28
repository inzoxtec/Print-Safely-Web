import { getFirestore } from "firebase-admin/firestore";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { defaults, validCatalog } from "@/lib/regional-pricing";

export const runtime="nodejs";
export async function GET(){
  const headers={"Cache-Control":"no-store"};
  try {
    if(!process.env.FIREBASE_ADMIN_JSON && !process.env.GOOGLE_APPLICATION_CREDENTIALS &&
      process.env.NEXT_PUBLIC_FIREBASE_EMULATORS!=="true")return Response.json(defaults,{headers});
    const snapshot=await getFirestore(adminApp()).doc("siteSettings/pricing").get();
    const catalog=snapshot.data()??defaults;
    if(validCatalog(catalog))return Response.json(catalog,{headers});
  } catch {}
  return Response.json({error:"Prices are temporarily unavailable."},{status:503,headers});
}
