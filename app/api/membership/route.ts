import { readAction } from "@/lib/api-body";
import { monitorAppCheck } from "@/lib/app-check-monitor";
import { adminApp } from "@/lib/firebase-admin.mjs";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { useServerPlans, allowance, grantTerms, validGrant, DAY, plans, type Access } from "@/lib/plans";

export const runtime = "nodejs";
class Invalid extends Error {}
const hash = (code:string) => createHash("sha256").update(code).digest("hex");
const newCode = () => randomBytes(12).toString("hex").toUpperCase();
const fail = (error:string,status=400) => Response.json({error},{status});

export async function POST(request: Request) {
  if (!useServerPlans) return fail("Membership services are not enabled.",503);
  const input=await readAction(request,72*1024,["status","publish","invite","join","spin","redeem"]);
  if(input instanceof Response)return input;
  const {body}=input;
  if(body.action!=="publish" && input.bytes>4096)return fail("Request too large.",413);
  let app;
  try { app = adminApp(); }
  catch { return fail("Account services are not configured yet.",503); }
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    const identity = token && await getAuth(app).verifyIdToken(token,true).catch(()=>null);
    if (!identity) return fail("Please sign in again.",401);
    const {uid} = identity;
    await monitorAppCheck(app, request, "membership");
    const {action} = body;
    const db = getFirestore(app);
    const member = db.collection("memberships").doc(uid);
    const codes = db.collection("rewardCodes");
    if(action==="status" && process.env.NODE_ENV==="development" &&
        process.env.NEXT_PUBLIC_FIREBASE_EMULATORS==="true"){
      const {refreshSandboxRenewal}=await import("@/lib/test-subscriptions");
      await refreshSandboxRenewal(db,uid).catch(()=>console.warn("Demo billing sync unavailable."));
    }

    const promo = process.env.REWARDS_ENABLED === "true";
    if (action !== "publish" && action !== "status") {
      if (!promo) return fail("Rewards are not open yet.",403);
      if (!identity.email_verified) return fail("Verify your email before using rewards.",403);
    }
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    if(action==="join" || action==="redeem"){
      if(!/^[A-F0-9]{24}$/.test(code))return fail("Check the code and try again.");
      // Commit attempts separately so an invalid code cannot roll back its own counter.
      const wait=await db.runTransaction(async tx=>{
        const row=(await tx.get(member)).data();
        const now=Date.now();
        const ongoing=row?.codeResetAt>now;
        const count=ongoing ? row?.codeAttempts??0 : 0;
        if(count>=10)return Math.ceil((row?.codeResetAt-now)/1000);
        tx.set(member,{codeAttempts:count+1,codeResetAt:ongoing?row?.codeResetAt:now+10*60000},{merge:true});
        return 0;
      });
      if(wait)return Response.json({error:"Too many code attempts. Try again in "+Math.ceil(wait/60)+" min."},
        {status:429,headers:{"Retry-After":String(wait),"Cache-Control":"no-store"}});
    }
    const result = await db.runTransaction(async tx => {
      const now = Date.now();
      const data = (await tx.get(member)).data() ?? {};
      const limits=(await tx.get(db.collection("siteSettings").doc("pricing"))).data()?.limits;
      const usage = allowance(data as Access,now,limits);
      const checkSpin=promo && (action==="status" || action==="spin");
      const spinPaused=checkSpin && (await tx.get(db.collection("rewardSettings").doc("campaign"))).data()?.spinPaused===true;
      if (action === "status") return {usage,promo,spinPaused,prizeExpired:!!data.prizeExpires && data.prizeExpires<=now,prizeExpires:data.prizeExpires,referralCount:data.referralCount??0,joined:!!data.referredBy,firstLink:!!data.firstLink,...(identity.email_verified && promo ? {invite:data.invite,spun:!!data.spun,won:!!data.won,prize:data.prize} : {})};
      if (action === "invite") {
        if ((data.referralCount??0)>=10) throw new Invalid("You have reached the 10-referral limit.");
        if (data.invite) return {invite:data.invite};
        const invite = newCode();
        tx.create(db.collection("invites").doc(invite),{uid});
        tx.set(member,{invite},{merge:true});
        return {invite};
      }
      if (action === "join") {
        if (data.referredBy || data.firstLink || !/^[A-F0-9]{24}$/.test(code))
          throw new Invalid("Use a valid invitation before creating your first link.");
        const owner = (await tx.get(db.collection("invites").doc(code))).data()?.uid;
        if (!owner || owner === uid) throw new Invalid("Please use an invitation from another account.");
        const inviter = (await tx.get(db.collection("memberships").doc(owner))).data();
        if (!inviter || inviter.invite!==code || (inviter.referralCount??0)>=10)
          throw new Invalid("This invitation is no longer available.");
        tx.set(member,{referredBy:owner},{merge:true});
        return {joined:true};
      }
      if (action === "spin") {
        if (data.spun) return {spun:true,won:!!data.won,prize:data.prize,prizeExpires:data.prizeExpires};
        if (spinPaused) throw new Invalid("Spins are paused. Your chance has not been used.");
        if (usage.plan!=="free") throw new Invalid("Save your spin until your current plan ends.");
        const prize = randomInt(1000) === 0 ? newCode() : null;
        if (prize) tx.create(codes.doc(hash(prize)),{uid,created:now,source:"spin",plan:"basic",months:1,expires:now+90*DAY});
        tx.set(member,{spun:true,won:!!prize,prize,prizeExpires:prize?now+90*DAY:null},{merge:true});
        return {spun:true,won:!!prize,prize,prizeExpires:prize?now+90*DAY:null};
      }
      if (action === "redeem") {
        if (usage.plan !== "free") throw new Invalid("Wait until your existing plan ends to redeem a code.");
        if (!/^[A-F0-9]{24}$/.test(code)) throw new Invalid("Check the code and try again.");
        const ref = codes.doc(hash(code));
        const gift = (await tx.get(ref)).data();
        if (!gift || gift.revoked || gift.claimed || gift.uid !== uid || !(gift.expires > now) ||
            !validGrant(gift.plan,gift.months))
          throw new Invalid("This code is invalid, expired, already used or for another account.");
        tx.update(ref,{claimed:now});
        tx.set(member,{...grantTerms(gift.plan,gift.months,now,limits),...(data.prize === code ? {prize:null} : {})},{merge:true});
        return {message:plans[gift.plan as keyof typeof plans].name+(gift.months?" activated for "+gift.months+" month(s).":" pass activated.")};
      }
      if (action !== "publish") throw new Invalid("Unknown action.");
      const {id,manifest,iv}=body;
      if(typeof id!=="string"||!/^[a-zA-Z0-9]{20}$/.test(id)||
        typeof manifest!=="string"||manifest.length>65536||manifest.length<32||!/^[A-Za-z0-9+/]+={0,2}$/.test(manifest)||
        typeof iv!=="string"||!/^[A-Za-z0-9+/]{16}$/.test(iv))throw new Invalid("Invalid encrypted package.");
      const ref=db.collection("privateShares").doc(id);
      const draft=(await tx.get(ref)).data();
      if(!draft||draft.ownerUid!==uid||!(draft.cleanupAt>now))throw new Invalid("Upload expired or unavailable.");
      if(draft.status==="active" && draft.manifest===manifest && draft.iv===iv)return {id,expiresAt:draft.expiresAt};
      if(draft.status!=="uploading"||draft.received!==draft.expected||draft.sizes.length>usage.files)
        throw new Invalid("Upload incomplete or over the current file allowance.");
      if (!usage.available) throw new Invalid("No links remaining. Check your plan for the next reset.");
      const referral = promo && !data.firstLink && data.referredBy && identity.email_verified;
      const inviter = referral ? db.collection("memberships").doc(data.referredBy) : null;
      const inviterData = inviter ? (await tx.get(inviter)).data() : null;
      const credit = inviterData && (inviterData.referralCount ?? 0) < 10;
      if (credit && inviter) tx.update(inviter,{bonus:FieldValue.increment(1),referralCount:FieldValue.increment(1)});
      tx.set(member,{period:usage.period,used:usage.used+(usage.remaining ? 1 : 0),
        bonus:usage.bonus-(usage.remaining ? 0 : 1)+(credit ? 1 : 0),firstLink:true},{merge:true});
      const expiresAt=now+Math.round(draft.hours*60)*60000;
      tx.update(ref,{manifest,iv,createdAt:now,expiresAt,cleanupAt:expiresAt,status:"active"});
      return {id,expiresAt};
    });
    return Response.json(result,{headers:{"Cache-Control":"private, no-store"}});
  } catch(error) {
    if (error instanceof Invalid) return fail(error.message);
    return fail("Account service unavailable. Please try again.",503);
  }
}
