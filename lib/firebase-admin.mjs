import { cert, getApps, initializeApp } from "firebase-admin/app";
import { readFileSync } from "node:fs";

export function adminApp() {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "true";
  if (!projectId) throw Error("Missing Firebase project ID.");
  const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const store = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulator || auth || store || projectId.startsWith("demo-")) {
    if (!emulator || process.env.NODE_ENV === "production" || projectId !== "demo-safelyprint" ||
        auth !== "127.0.0.1:9099" || store !== "127.0.0.1:8080") {
      throw Error("Both local Firebase emulators must be enabled together for demo-safelyprint.");
    }
  }
  const name = "membership-" + projectId;
  const existing = getApps().find(app => app.name === name);
  if (existing) return existing;
  if (emulator) return initializeApp({projectId},name);
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const secret = process.env.FIREBASE_ADMIN_JSON || (path && readFileSync(path, "utf8"));
  if (!secret) throw Error("Firebase Admin is not configured.");
  const key = JSON.parse(secret);
  if (key.project_id !== projectId || key.type !== "service_account") throw Error("Firebase project mismatch.");
  return initializeApp({projectId,credential:cert(key)},name);
}
