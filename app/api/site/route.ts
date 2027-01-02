import { publicSnapshot } from "@/lib/public-snapshot";
import { getFirestore } from "firebase-admin/firestore";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { siteDefaults,validSite,placements } from "@/lib/site-controls";

export const runtime="nodejs";
const directoryRows=publicSnapshot(async()=>{
  const rows=await getFirestore(adminApp()).collection("directorySettings").select("placement").get();
  return rows.docs.flatMap(row=>{
    const p=row.get("placement");
    return placements.includes(p)?[[row.id,p]]:[];
  });
});
const display=publicSnapshot(async()=>
  (await getFirestore(adminApp()).doc("siteSettings/display").get()).data()??siteDefaults);
export async function GET(request:Request){
  const headers={"Cache-Control":"no-store"};
  const directory=new URL(request.url).searchParams.get("view")==="directory";
  try{
    if(!process.env.FIREBASE_ADMIN_JSON && !process.env.GOOGLE_APPLICATION_CREDENTIALS && process.env.NEXT_PUBLIC_FIREBASE_EMULATORS!=="true")
      return Response.json(directory?[]:siteDefaults,{headers});
    if(directory)return Response.json(await directoryRows(),{headers});
    const data=await display();
    if(validSite(data))return Response.json(data,{headers});
  }catch{}
  return Response.json({error:"Website settings unavailable."},{status:503,headers});
}
