import { adminApp } from "../lib/firebase-admin.mjs";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createHash, randomBytes } from "node:crypto";
import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const [uid,plan,months,confirm] = process.argv.slice(2);
if (!uid || !["basic","platinum","gold"].includes(plan) || !["1","12"].includes(months) || confirm!=="--issue")
  throw Error("Usage: node scripts/issue-winner.mjs FIREBASE_UID basic|platinum|gold 1|12 --issue");
const app=adminApp();
const user=await getAuth(app).getUser(uid);
if(!user.emailVerified || user.disabled) throw Error("Winner needs a verified, active account.");
const code=randomBytes(12).toString("hex").toUpperCase();
const key=createHash("sha256").update(code).digest("hex");
await getFirestore(app).collection("rewardCodes").doc(key).create({
  uid,plan,source:"manual",created:Date.now(),months:Number(months),expires:Date.now()+90*86400000
});
console.log("Deliver privately to the winner. Valid for 90 days:",code);
