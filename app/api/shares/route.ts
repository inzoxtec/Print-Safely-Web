import { readAction } from "@/lib/api-body";
import { monitorAppCheck } from "@/lib/app-check-monitor";
import {adminApp} from "@/lib/firebase-admin.mjs";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {createHash,randomBytes,scrypt,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import {allowance} from "@/lib/plans";
import {purgeExpired} from "@/lib/share-cleanup";

export const runtime="nodejs";
const derive=promisify(scrypt);
const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
const secret=()=>randomBytes(32).toString("hex");
const code=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const reply=(value:object,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const deny=(error="This link is unavailable or has expired.",status=403)=>reply({error},status);
const minute=60000;
function retryPin(error:string,seconds:number){
  const response=deny(error,429);
  response.headers.set("Retry-After",String(seconds));
  return response;
}
const segment=900*1024;
const maxBytes=10*1024*1024;
const lengthFor=(n:number)=>4*Math.ceil((n+16)/3);
const validPin=(pin:unknown):pin is string=>typeof pin==="string"&&/^[0-9]{6}$/.test(pin);
const base64=/^[A-Za-z0-9+/]+={0,2}$/;

export async function POST(req:Request){
  try{
    const input=await readAction(req,980000,["open","read","finish","check","list","eraseAccount","begin","revoke","cancel","part"]);
    if(input instanceof Response)return input;
    const {body,bytes}=input;
    const {action,id,pin,token,session,index,part}=body;
    // Reject malformed viewer requests before doing database work.
    if(action==="open" && (!code(token)||!validPin(pin)))return deny();
    if(["read","finish","check"].includes(action) && !code(session))return deny();
    if(action!=="part" && bytes>8192)return deny("Request too large.",413);
    const app=adminApp(),db=getFirestore(app),shares=db.collection("privateShares");
    let uid="";
    if(!["open","read","finish","check"].includes(action)){
      const bearer=req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
      const identity=bearer&&await getAuth(app).verifyIdToken(bearer,true).catch(()=>null);
      if(!identity)return deny("Sign in again.",401);
      uid=identity.uid;
      await monitorAppCheck(app, req, "shares");
      if(action==="list"||action==="eraseAccount"){
        if(action==="eraseAccount" && (!identity.auth_time || Date.now()/1000-identity.auth_time>300))return deny("Please reauthenticate.");
        if(action==="eraseAccount" && uid===process.env.REWARDS_OWNER_UID?.trim())
          return deny("Transfer site ownership before deleting the owner account.",409);
        const rows=await shares.where("ownerUid","==",uid).select("status","createdAt","expiresAt","printCount","printLimit","sizes","failed").get();
        if(action==="eraseAccount"){
          // Legacy records require a separate migration because their owner fields were publicly writable.
          const legacy=await db.collection("documents").where("ownerUid","==",uid).select().limit(1).get();
          if(!legacy.empty)return deny("This account has legacy uploads. Contact support for secure cleanup before deletion.",409);
          const shop=db.collection("shops").doc(uid);
          const listing=await shop.get();
          if(listing.exists && listing.get("ownerId")!==uid)return deny("Shop ownership needs support review before deletion.",409);
          for(const row of rows.docs){
            await row.ref.set({status:"revoked",cleanupAt:0,ownerUid:uid});
            await purgeExpired(row.ref);
          }
          // Fail closed if ownership changes during cleanup. Missing records are safe on retry.
          await db.runTransaction(async tx=>{
            const current=await tx.get(shop);
            if(current.exists && current.get("ownerId")!==uid)throw Error("Shop ownership changed");
            tx.delete(db.collection("users").doc(uid));
            tx.delete(shop);
            tx.delete(db.collection("directorySettings").doc(uid));
          });
          return reply({ok:true});
        }
        return reply({links:rows.docs.flatMap(row=>{
          const d=row.data();
          if(!["active","exhausted"].includes(d.status))return [];
          return [{docId:row.id,createdAt:d.createdAt,expiresAt:d.expiresAt,printCount:d.printCount,
            printLimit:d.printLimit,status:d.failed>=5?"locked":d.status==="exhausted"?"printed":"active",protected:true,
            files:d.sizes.map((_:number,i:number)=>({name:"Private file "+(i+1),type:"",totalChunks:0}))}];
        }).sort((a,b)=>b.createdAt-a.createdAt)});
      }
      if(action==="begin"){
        const {sizes,hours,printLimit,blur}=body;
        if(!validPin(pin)||!Array.isArray(sizes)||!sizes.length||sizes.length>20||
          sizes.some(n=>!Number.isSafeInteger(n)||n<=0||n>maxBytes)||
          ![0.0166,0.0833,1,3,6,9,12,18,24].includes(hours)||
          !Number.isInteger(printLimit)||printLimit<1||printLimit>5||typeof blur!=="boolean")
          return deny("Check file sizes, six-digit PIN, session limit and expiry.",400);
        const member=db.collection("memberships").doc(uid);
        const ref=shares.doc(),access=secret();
        // The random link credential doubles as the per-share salt and is not stored in plaintext.
        const verifier=(await derive(pin,access,32) as Buffer).toString("hex");
        return await db.runTransaction(async tx=>{
          const now=Date.now();
          const [account,catalog]=await tx.getAll(member,db.doc("siteSettings/pricing"));
          const data=account.data()??{};
          const usage=allowance(data,now,catalog.data()?.limits);
          if(!usage.available||sizes.length>usage.files)return deny("Your plan allowance has been reached.");
          const windowId=Math.floor(now/3600000);
          const starts=data.uploadWindow===windowId?data.uploadStarts??0:0;
          if(starts>=usage.links+usage.bonus+5)return deny("Too many upload attempts. Try again later.",429);
          tx.set(member,{uploadWindow:windowId,uploadStarts:starts+1},{merge:true});
          tx.create(ref,{ownerUid:uid,status:"uploading",cleanupAt:now+30*minute,sizes,
            hours,printLimit,blurEnabled:blur,received:0,expected:sizes.reduce((n:number,v:number)=>n+Math.ceil(lengthFor(v)/segment),0),
            verifier,tokenHash:digest(access),failed:0,printCount:0,sessions:[]});
          return reply({id:ref.id,token:access});
        });
      }
    }
    if(typeof id!=="string"||!/^[a-zA-Z0-9]{20}$/.test(id))return deny();
    const ref=shares.doc(id);
    const result=await db.runTransaction(async tx=>{
      const d=(await tx.get(ref)).data();
      const now=Date.now();
      if(!d || d.status==="revoked")return deny();
      if(action==="revoke"||action==="cancel"){
        if(d.ownerUid!==uid || (action==="cancel"&&d.status!=="uploading"))return deny();
        tx.set(ref,{ownerUid:uid,status:"revoked",cleanupAt:0});
        return reply({ok:true});
      }
      if(!(now<d.cleanupAt))return deny();
      if(action==="open"){
        if(d.status!=="active" || now>=d.expiresAt || d.printCount>=d.printLimit ||
          !code(token)||digest(token)!==d.tokenHash || !validPin(pin))return deny();
        if(d.failed>=5)return deny("Too many attempts. Ask the sender for a new link.",429);
        // A single transactional deadline applies across browsers and server instances.
        if(d.retryAt>now)return retryPin("Please wait before trying again.",Math.ceil((d.retryAt-now)/1000));
        const actual=await derive(pin,token,32) as Buffer;
        if(!timingSafeEqual(actual,Buffer.from(d.verifier,"hex"))){
          const failed=d.failed+1;
          const seconds=2 ** failed;
          const locked=failed>=5;
          tx.update(ref,{failed,retryAt:locked?0:Date.now()+seconds*1000,
            ...(locked ? {status:"exhausted",cleanupAt:d.sessions.length?d.cleanupAt:0} : {})});
          if(failed>=5)return deny("Link locked. Ask the sender for a new link.",429);
          return retryPin("Incorrect PIN. "+(5-failed)+(failed===4?" attempt left.":" attempts left."),seconds);
        }
        const credential=secret(),printCount=d.printCount+1;
        const until=d.expiresAt;
        if(until<=Date.now())return deny();
        const last=printCount>=d.printLimit;
        tx.update(ref,{printCount,failed:0,retryAt:0,status:last?"exhausted":"active",cleanupAt:until,
          sessions:[...d.sessions,{hash:digest(credential),until}]});
        return reply({session:credential,until,remainingMs:until-Date.now(),manifest:d.manifest,iv:d.iv,printCount,printLimit:d.printLimit,
          blurEnabled:d.blurEnabled,parts:d.sizes.map((v:number)=>Math.ceil(lengthFor(v)/segment))});
      }
      if(action==="read"||action==="finish"||action==="check"){
        if(!code(session)||!["active","exhausted"].includes(d.status)||!(now<d.expiresAt))return deny();
        const key=digest(session);
        const live=d.sessions.filter((s:{until:number})=>s.until>now);
        const current=live.find((s:{hash:string})=>s.hash===key);
        if(!current)return deny();
        if(action==="check"){
          const until=Math.min(current.until,d.expiresAt);
          if(until<=Date.now())return deny();
          return reply({until,remainingMs:until-Date.now()});
        }
        if(action==="finish"){
          const remaining=live.filter((s:{hash:string})=>s.hash!==key);
          tx.update(ref,{sessions:remaining,cleanupAt:d.status==="exhausted"&&!remaining.length?0:d.cleanupAt});
          return reply({ok:true});
        }
      }else if(action!=="part"||d.ownerUid!==uid||d.status!=="uploading")return deny();
      if(!Number.isInteger(index)||index<0||index>=d.sizes.length||!Number.isInteger(part)||part<0)return deny();
      const length=Math.min(segment,lengthFor(d.sizes[index])-part*segment);
      if(length<=0)return deny();
      const block=ref.collection("parts").doc(index+"_"+part);
      const stored=await tx.get(block);
      if(action==="read")return stored.exists?reply({data:stored.get("data")}):deny();
      if(typeof body.data!=="string"||body.data.length!==length||!base64.test(body.data))return deny("Invalid file segment.",400);
      if(stored.exists)return stored.get("data")===body.data?reply({ok:true}):deny();
      tx.create(block,{data:body.data});
      tx.update(ref,{received:d.received+1});
      return reply({ok:true});
    });
    if(result.ok&&["finish","revoke","cancel"].includes(action))await purgeExpired(ref,Date.now()+3000).catch(()=>console.warn("Cleanup queued for retry."));
    return result;
  }catch{return deny("Document service unavailable. Please retry.",503)}
}
