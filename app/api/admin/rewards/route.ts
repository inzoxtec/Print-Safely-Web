import { defaults, validCatalog } from "@/lib/regional-pricing";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { allowance, DAY, monthly, useServerPlans } from "@/lib/plans";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { randomBytes, createHash } from "node:crypto";

export const runtime = "nodejs";
const reply = (body:object,status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const fail = (error:string,status=400) => reply({error},status);

function localManagement(){
  return !useServerPlans && process.env.NODE_ENV==="development" &&
    process.env.OWNER_READ_ONLY==="false" &&
    Boolean(process.env.REWARDS_OWNER_UID?.trim() && process.env.REWARDS_OWNER_EMAIL?.trim());
}

function ownerEnabled(){
  return useServerPlans || localManagement() || (process.env.NODE_ENV==="development" && process.env.OWNER_READ_ONLY==="true");
}

export async function GET() {
  // Public readiness only. No owner identifier, project secrets or records.
  return reply({configured: Boolean((process.env.REWARDS_OWNER_UID?.trim() || process.env.REWARDS_OWNER_EMAIL?.trim()) && ownerEnabled() &&
    (process.env.FIREBASE_ADMIN_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "true"))});
}

export async function POST(request:Request) {
  const ownerId=process.env.REWARDS_OWNER_UID?.trim();
  const ownerEmail=process.env.REWARDS_OWNER_EMAIL?.trim().toLowerCase();
  if ((!ownerId && !ownerEmail) || !ownerEnabled()) return fail("Owner tools are not configured.",503);
  try {
    const app=adminApp();
    const auth=getAuth(app);
    const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    const identity=token && await auth.verifyIdToken(token,true).catch(()=>null);
    if (!identity || !identity.email_verified || (ownerId && identity.uid!==ownerId) ||
        (ownerEmail && identity.email?.toLowerCase()!==ownerEmail))
      return fail("Only the verified rewards owner can use these tools.",403);

    const owner=identity.uid;
    const current=await auth.getUser(owner);
    if (current.disabled || !current.emailVerified || (ownerEmail && current.email?.toLowerCase()!==ownerEmail))
      return fail("Owner access is unavailable.",403);
    const body=await request.json().catch(()=>null);
    const db=getFirestore(app);
    const staging=localManagement();
    const readOnly=!staging && (!useServerPlans || process.env.OWNER_READ_ONLY==="true");
    if(readOnly && !["session","overview","lookup","pricing"].includes(body?.action))
      return fail("Owner tools are read-only.",403);
    const active=staging || (!readOnly && process.env.REWARDS_ENABLED==="true");
    const settings=db.collection("rewardSettings").doc("campaign");
    if(body?.action==="session") return reply({owner:true});
    if(body?.action==="pricing" || body?.action==="savePricing"){
      const ref=db.doc("siteSettings/pricing");
      if(body.action==="pricing"){
        const catalog=(await ref.get()).data()??defaults;
        return validCatalog(catalog)? reply({catalog,readOnly}):fail("Invalid pricing data.",503);
      }
      const draft=body.catalog;
      if(!validCatalog(draft))return fail("Check the prices, annual totals and featured plans.");
      const next={...draft,version:draft.version+1};
      const saved=await db.runTransaction(async tx=>{
        const previous=(await tx.get(ref)).data()??defaults;
        if(previous.version!==draft.version)return false;
        tx.set(ref,next);
        tx.create(db.collection("pricingHistory").doc(),{previous,version:next.version,changedAt:Date.now(),changedBy:owner});
        return true;
      });
      return saved?reply({catalog:next}):fail("Prices changed in another tab. Reload before editing.",409);
    }
    if(body?.action==="overview"){
      const members=db.collection("memberships");
      const codes=db.collection("rewardCodes");
      const [profiles,shops,links,spins,wins,issued,claimed,referrals,config,recent]=await Promise.all([
        db.collection("users").count().get(),db.collection("shops").count().get(),
        db.collection("documents").count().get(),members.where("spun","==",true).count().get(),
        members.where("won","==",true).count().get(),codes.count().get(),
        codes.where("claimed",">",0).count().get(),members.where("referralCount",">",0).count().get(),
        settings.get(),codes.orderBy("created","desc").limit(10).get()
      ]);
      return reply({active,readOnly,staging,paused:config.data()?.spinPaused===true,
        stats:{"User profiles":profiles.data().count,"Shop listings":shops.data().count,
          "Stored print links":links.data().count,"Successful inviters":referrals.data().count,
          "Spins used":spins.data().count,"Spin winners":wins.data().count,
          "Codes issued":issued.data().count,"Codes redeemed":claimed.data().count},
        recent:recent.docs.map(row=>{
          const g=row.data();
          return {ref:row.id.slice(-8),source:g.source??"manual",created:g.created,plan:g.plan,months:g.months,
            status:g.claimed?"Redeemed":g.revoked?"Revoked":g.expires<=Date.now()?"Expired":"Available"};
        })});
    }
    if(body?.action==="spinSetting"){
      if(!active || typeof body.paused!=="boolean") return fail("Campaign is offline or the setting is invalid.");
      const batch=db.batch();
      const change={spinPaused:body.paused,changedAt:Date.now(),changedBy:owner};
      batch.set(settings,change,{merge:true});
      batch.create(db.collection("rewardAudit").doc(),change);
      await batch.commit();
      return reply({paused:body.paused});
    }
    if (!body || typeof body.email!=="string" || !body.email.trim()) return fail("Enter the winner’s registered email.");
    const account=await auth.getUserByEmail(body.email.trim()).catch(()=>null);
    if (!account) return fail("No matching Firebase account found.",404);
    const uid=account.uid;
    const codes=db.collection("rewardCodes");
    const now=Date.now();
    const member=(await db.collection("memberships").doc(uid).get()).data() ?? {};
    const usage=allowance(member,now);
    if (body.action==="lookup") {
      const history=await codes.where("uid","==",uid).get();
      return reply({uid,email:account.email,eligible:account.emailVerified && !account.disabled,
        active,usage,referrals:member.referralCount??0,spun:!!member.spun,
        codes:history.docs.map(snapshot=>{
          const gift=snapshot.data();
          return {id:snapshot.id,plan:gift.plan,months:gift.months,expires:gift.expires,
            source:gift.source??"manual", status:gift.claimed?"Redeemed":gift.revoked?"Revoked":
              gift.expires<=now?"Expired":"Available"};
        }).sort((a,b)=>b.expires-a.expires)});
    }
    if(body.uid!==uid) return fail("Look up this account again before making changes.");
    if(body.action==="issue"){
      if(!active || account.disabled || !account.emailVerified || usage.plan!=="free")
        return fail("Select an active, verified free account during an open campaign.");
      if(!monthly.includes(body.plan) || ![1,12].includes(body.months)) return fail("Choose a plan and duration.");
      const code=randomBytes(12).toString("hex").toUpperCase();
      const id=createHash("sha256").update(code).digest("hex");
      const expires=now+90*DAY;
      await codes.doc(id).create({uid,plan:body.plan,months:body.months,expires,source:"quiz",created:now,issuedBy:owner});
      return reply({code,expires});
    }
    if(body.action==="revoke" && typeof body.id==="string" && /^[a-f0-9]{64}$/.test(body.id)){
      const ref=codes.doc(body.id);
      const revoked=await db.runTransaction(async tx=>{
        const gift=(await tx.get(ref)).data();
        if(!gift || gift.uid!==uid || gift.claimed || gift.revoked || gift.expires<=now || gift.source==="spin")return false;
        tx.update(ref,{revoked:now,revokedBy:owner});
        return true;
      });
      return revoked?reply({revoked}):fail("This code cannot be revoked.",409);
    }
    return fail("Invalid operation.");
  } catch {return fail("Reward management is unavailable. Refresh the account before retrying.",503)}
}
