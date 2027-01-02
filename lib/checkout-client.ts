import type {User} from "firebase/auth";
export async function checkoutRequest(user:User,body:object){
  const {action,months,subscriptionId}=body as {action?:string;months?:number;subscriptionId?:string};
  const endpoint=action==="create" && months===0?"/api/create-order":
    action==="verify" && !subscriptionId?"/api/verify-payment":"/api/checkout";
  // A no-referrer document can send Origin: null on same-origin POSTs.
  // Send only our origin to the local checkout, never the path or query.
  const response=await fetch(endpoint,{method:"POST",mode:"same-origin",referrerPolicy:"strict-origin",redirect:"error",cache:"no-store",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+await user.getIdToken()},
    body:JSON.stringify(body)});
  const data=await response.json().catch(()=>null);
  if(!data)throw Error(response.status===429?"Too many attempts. Wait a minute.":"Unable to confirm payment. Check the last order.");
  if(!response.ok)throw Error(data.error||"Test checkout unavailable.");
  return data;
}

