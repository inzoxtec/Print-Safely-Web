import { adminApp } from "@/lib/firebase-admin.mjs";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { useServerPlans, allowance, addMonths, DAY, monthly, plans, type Access } from "@/lib/plans";

export const runtime = "nodejs";
class Invalid extends Error {}
const hash = (code:string) => createHash("sha256").update(code).digest("hex");
const newCode = () => randomBytes(12).toString("hex").toUpperCase();
const fail = (error:string,status=400) => Response.json({error},{status});

export async function POST(request: Request) {
  if (!useServerPlans) return fail("Membership services are not enabled.",503);
  let app;
  try { app = adminApp(); }
  catch { return fail("Account services are not configured yet.",503); }
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    const identity = token && await getAuth(app).verifyIdToken(token,true).catch(()=>null);
    if (!identity) return fail("Please sign in again.",401);
    const {uid} = identity;
    const body = await request.json().catch(()=>null);
    if (!body || typeof body.action !== "string") return fail("Invalid request.");
    const {action} = body;
    const db = getFirestore(app);
    const member = db.collection("memberships").doc(uid);
    const codes = db.collection("rewardCodes");
    const now = Date.now();
    const promo = process.env.REWARDS_ENABLED === "true";
    if (action !== "publish" && action !== "status") {
      if (!promo) return fail("Rewards are not open yet.",403);
      if (!identity.email_verified) return fail("Verify your email before using rewards.",403);
    }
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const result = await db.runTransaction(async tx => {
      const data = (await tx.get(member)).data() ?? {};
      const usage = allowance(data as Access,now);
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
            !monthly.includes(gift.plan) || ![1,12].includes(gift.months))
          throw new Invalid("This code is invalid, expired, already used or for another account.");
        tx.update(ref,{claimed:now});
        tx.set(member,{plan:gift.plan,start:now,end:addMonths(now,gift.months),used:0,...(data.prize === code ? {prize:null} : {})},{merge:true});
        return {message:plans[gift.plan as keyof typeof plans].name+" activated for "+gift.months+" month(s)."};
      }
      if (action !== "publish") throw new Invalid("Unknown action.");
      const {id,files,hours,printLimit,pin,blur} = body;
      if (typeof id !== "string" || !/^[a-zA-Z0-9]{20}$/.test(id) ||
          !Array.isArray(files) || !files.length || files.length > usage.files ||
          ![0.0166,0.0833,1,3,6,9,12,18,24].includes(hours) ||
          !Number.isSafeInteger(printLimit) || printLimit < 1 ||
          (pin !== null && (typeof pin !== "string" || !/^\d{4,6}$/.test(pin))))
        throw new Invalid("Check the file count, expiry and print settings.");
      const metadata = files.map(f=>{
        if (!f || !Number.isInteger(f.totalChunks) || f.totalChunks < 1 || f.totalChunks > 20 ||
            ![f.name,f.type,f.ivString,f.keyString].every(v=>typeof v==="string" && v.length<=512))
          throw new Invalid("Invalid file details.");
        return {name:f.name,type:f.type,ivString:f.ivString,keyString:f.keyString,totalChunks:f.totalChunks};
      });
      const ref = db.collection("documents").doc(id);
      const existing = await tx.get(ref);
      if (existing.exists && existing.data()?.ownerUid === uid) return {id};
      if (!usage.available) throw new Invalid("No links remaining. Check your plan for the next reset.");
      const referral = promo && !data.firstLink && data.referredBy && identity.email_verified;
      const inviter = referral ? db.collection("memberships").doc(data.referredBy) : null;
      const inviterData = inviter ? (await tx.get(inviter)).data() : null;
      const credit = inviterData && (inviterData.referralCount ?? 0) < 10;
      if (credit && inviter) tx.update(inviter,{bonus:FieldValue.increment(1),referralCount:FieldValue.increment(1)});
      tx.set(member,{period:usage.period,used:usage.used+(usage.remaining ? 1 : 0),
        bonus:usage.bonus-(usage.remaining ? 0 : 1)+(credit ? 1 : 0),firstLink:true},{merge:true});
      tx.create(ref,{docId:id,ownerUid:uid,files:metadata,createdAt:new Date(now),
        expiresAt:new Date(now+Math.round(hours*60)*60000),printLimit,printCount:0,
        pinCode:pin,blurEnabled:blur===true,status:"active"});
      return {id};
    });
    return Response.json(result);
  } catch(error) {
    if (error instanceof Invalid) return fail(error.message);
    return fail("Account service unavailable. Please try again.",503);
  }
}
