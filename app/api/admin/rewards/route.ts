import { readAction } from "@/lib/api-body";
import { monitorAppCheck } from "@/lib/app-check-monitor";
import {siteDefaults,validSite,placements} from "@/lib/site-controls";
import { defaults, validCatalog } from "@/lib/regional-pricing";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { allowance, DAY, validGrant, useServerPlans } from "@/lib/plans";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { randomBytes, createHash } from "node:crypto";

export const runtime = "nodejs";
const reply = (body:object,status=200) => Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const fail = (error:string,status=400) => reply({error},status);

function localManagement(){
  return process.env.NODE_ENV==="development" && process.env.REWARDS_ENABLED!=="true" &&
    process.env.OWNER_READ_ONLY==="false" &&
    Boolean(process.env.REWARDS_OWNER_UID?.trim() && process.env.REWARDS_OWNER_EMAIL?.trim());
}

function ownerEnabled(){
  return useServerPlans || localManagement() || (process.env.NODE_ENV==="development" && process.env.OWNER_READ_ONLY==="true");
}

export async function GET() {
  // Public readiness only. No owner identifier, project secrets or records.
  return reply({configured: Boolean((process.env.REWARDS_OWNER_UID?.trim() && process.env.REWARDS_OWNER_EMAIL?.trim()) && ownerEnabled() &&
    (process.env.FIREBASE_ADMIN_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "true"))});
}

export async function POST(request:Request) {
  const ownerId=process.env.REWARDS_OWNER_UID?.trim();
  const ownerEmail=process.env.REWARDS_OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerId || !ownerEmail || !ownerEnabled()) return fail("Owner tools are not configured.",503);
  try {
    const app=adminApp();
    const auth=getAuth(app);
    const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    const identity=token && await auth.verifyIdToken(token,true).catch(()=>null);
    if (!identity || !identity.email_verified || identity.uid!==ownerId ||
        identity.email?.toLowerCase()!==ownerEmail)
      return fail("Only the verified rewards owner can use these tools.",403);

    const owner=identity.uid;
    await monitorAppCheck(app, request, "owner");
    const current=await auth.getUser(owner);
    if (current.disabled || !current.emailVerified || current.email?.toLowerCase()!==ownerEmail)
      return fail("Owner access is unavailable.",403);
    const input=await readAction(request,128*1024,["session","customers","shops","placement","site","saveSite",
      "history","pricing","savePricing","overview","spinSetting","lookup","issue","revoke"]);
    if(input instanceof Response)return input;
    const {body}=input;
    const db=getFirestore(app);
    const staging=localManagement();
    const readOnly=!staging && (!useServerPlans || process.env.OWNER_READ_ONLY==="true");
    if(readOnly && !["session","overview","lookup","pricing","site","customers","shops","history"].includes(body?.action))
      return fail("Owner tools are read-only.",403);
    const active=staging || (!readOnly && process.env.REWARDS_ENABLED==="true");
    const settings=db.collection("rewardSettings").doc("campaign");
    if(body?.action==="session") return reply({owner:true});
    const audit=db.collection("ownerChanges");
    if(body?.action==="customers"){
      if(body.cursor!==undefined && (typeof body.cursor!=="string" || body.cursor.length>4096))return fail("Invalid page.");
      const page=await auth.listUsers(30,body.cursor);
      return reply({customers:page.users.map(u=>({email:u.email??"",verified:u.emailVerified,disabled:u.disabled,created:u.metadata.creationTime})),cursor:page.pageToken});
    }
    if(body?.action==="shops"){
      if(body.cursor!==undefined && (typeof body.cursor!=="string" || !body.cursor || body.cursor.includes("/")))return fail("Invalid page.");
      const query=db.collection("shops").orderBy("__name__");
      const page=await (body.cursor?query.startAfter(body.cursor):query).limit(31).select("shopName","city","isSponsored").get();
      const shops=page.docs.slice(0,30);
      const prefs=shops.length?await db.getAll(...shops.map(row=>db.collection("directorySettings").doc(row.id))):[];
      return reply({shops:shops.map((row,i)=>({id:row.id,name:String(row.get("shopName")||"Print shop"),city:String(row.get("city")||""),
        sponsored:row.get("isSponsored")===true,placement:prefs[i].get("placement")??"Default"})),cursor:page.size>30?shops[29].id:undefined});
    }
    if(body?.action==="placement"){
      const {id,placement,previous}=body;
      if(typeof id!=="string" || !id || id.includes("/") || !placements.includes(placement))return fail("Invalid shop setting.");
      const shop=db.collection("shops").doc(id),ref=db.collection("directorySettings").doc(id);
      const ok=await db.runTransaction(async tx=>{
        const [listing,pref]=await tx.getAll(shop,ref);
        if(!listing.exists || (pref.get("placement")??"Default")!==previous)return false;
        if(placement==="Default")tx.delete(ref);else tx.set(ref,{placement});
        tx.create(audit.doc(),{label:"Directory · "+String(listing.get("shopName")||"Print shop").slice(0,80)+" · "+previous+" → "+placement,changedAt:Date.now(),changedBy:owner});
        return true;
      });
      return ok?reply({placement}):fail("Listing changed. Refresh and try again.",409);
    }
    if(body?.action==="site" || body?.action==="saveSite"){
      const ref=db.doc("siteSettings/display");
      if(body.action==="site")return reply({site:(await ref.get()).data()??siteDefaults,readOnly});
      if(!validSite(body.site))return fail("Check the announcement and advertising settings.");
      const next={...body.site,version:body.site.version+1};
      const ok=await db.runTransaction(async tx=>{
        const before=(await tx.get(ref)).data()??siteDefaults;
        if(before.version!==body.site.version)return false;
        tx.set(ref,next);
        tx.create(audit.doc(),{label:[before.ads!==next.ads?(next.ads?"Ad placement enabled":"Ad placement paused"):"",before.announcement!==next.announcement?"Homepage announcement updated":""].filter(Boolean).join(" · ")||"Website settings saved",changedAt:Date.now(),changedBy:owner});
        return true;
      });
      return ok?reply({site:next}):fail("Settings changed. Refresh before saving.",409);
    }
    if(body?.action==="history"){
      const load=(name:string)=>db.collection(name).orderBy("changedAt","desc").limit(30).get();
      const [changes,prices,draws]=await Promise.all([load("ownerChanges"),load("pricingHistory"),load("rewardAudit")]);
      const events=[...changes.docs.map(r=>({label:r.get("label"),at:r.get("changedAt")})),
        ...prices.docs.map(r=>({label:"Pricing saved · version "+r.get("version"),at:r.get("changedAt")})),
        ...draws.docs.map(r=>({label:r.get("spinPaused")?"Prize draw paused":"Prize draw enabled",at:r.get("changedAt")}))];
      return reply({events:events.sort((a,b)=>b.at-a.at).slice(0,30)});
    }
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
        db.collection("privateShares").where("status","==","active").count().get(),members.where("spun","==",true).count().get(),
        members.where("won","==",true).count().get(),codes.count().get(),
        codes.where("claimed",">",0).count().get(),members.where("referralCount",">",0).count().get(),
        settings.get(),codes.orderBy("created","desc").limit(10).get()
      ]);
      return reply({active,readOnly,staging,paused:config.data()?.spinPaused===true,
        stats:{"User profiles":profiles.data().count,"Shop listings":shops.data().count,
          "Active website links":links.data().count,"Successful inviters":referrals.data().count,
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
    const usage=allowance(member,now,(await db.doc("siteSettings/pricing").get()).data()?.limits);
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
      if(!validGrant(body.plan,body.months)) return fail("Choose a plan and duration.");
      const code=randomBytes(12).toString("hex").toUpperCase();
      const id=createHash("sha256").update(code).digest("hex");
      const expires=now+90*DAY;
      const batch=db.batch();
      batch.create(codes.doc(id),{uid,plan:body.plan,months:body.months,expires,source:"quiz",created:now,issuedBy:owner});
      batch.create(audit.doc(),{label:"Issued "+body.plan+(body.months?" · "+body.months+" mo":" pass")+" · "+id.slice(-8),changedAt:now,changedBy:owner});
      await batch.commit();
      return reply({code,expires});
    }
    if(body.action==="revoke" && typeof body.id==="string" && /^[a-f0-9]{64}$/.test(body.id)){
      const ref=codes.doc(body.id);
      const revoked=await db.runTransaction(async tx=>{
        const gift=(await tx.get(ref)).data();
        if(!gift || gift.uid!==uid || gift.claimed || gift.revoked || gift.expires<=now || gift.source==="spin")return false;
        tx.create(audit.doc(),{label:"Revoked code · "+body.id.slice(-8),changedAt:now,changedBy:owner});
        tx.update(ref,{revoked:now,revokedBy:owner});
        return true;
      });
      return revoked?reply({revoked}):fail("This code cannot be revoked.",409);
    }
    return fail("Invalid operation.");
  } catch {return fail("Reward management is unavailable. Refresh the account before retrying.",503)}
}
