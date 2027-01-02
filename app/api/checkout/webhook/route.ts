import {getFirestore} from "firebase-admin/firestore";
import {adminApp} from "@/lib/firebase-admin.mjs";
import {sandboxGateway,signed,syncSubscription} from "@/lib/test-subscriptions";

export const runtime="nodejs";
export async function POST(request:Request){
  const config=sandboxGateway();
  const secret=process.env.RAZORPAY_TEST_WEBHOOK_SECRET;
  if(!config || !secret || secret===config.secret)return new Response(null,{status:404});
  const reader=request.body?.getReader();
  if(!reader)return new Response(null,{status:400});
  const chunks:Uint8Array[]=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>131072){void reader.cancel();return new Response(null,{status:413})}
    chunks.push(value);
  }
  const raw=Buffer.concat(chunks,size);
  if(!signed(raw,request.headers.get("x-razorpay-signature"),secret))return new Response(null,{status:403});
  try{
    const event=JSON.parse(raw.toString("utf8"));
    const id=event.payload?.subscription?.entity?.id;
    if(event.event?.startsWith("subscription.") && typeof id==="string" && /^sub_[a-zA-Z0-9]+$/.test(id)){
      const db=getFirestore(adminApp());
      if((await db.collection("sandboxSubscriptions").doc(id).get()).exists)
        await syncSubscription(db,config.gateway,id);
    }
    return new Response(null,{status:204});
  }catch{return new Response(null,{status:503})}
}
