// lib/firebase.ts
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from "firebase/app-check";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore"; // Import Firestore
import { getStorage } from "firebase/storage";     // Import Storage

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const local = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "true";
if (local && (process.env.NODE_ENV === "production" || firebaseConfig.projectId !== "demo-safelyprint")) {
  throw new Error("Local Firebase requires a demo project and development mode.");
}
const firstLoad = !getApps().length;

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// The public site key is scoped to our production domains in Google Cloud.
const siteKey = "6LeEPlYuAAAAAFIwOJZoM3ez7dwtt7QfZVUO9NeC";
export function startAppCheck(target: typeof app) {
  if (typeof window === "undefined" || local || target.options.projectId !== "print-safely" ||
      !["safelyprint.com", "www.safelyprint.com"].includes(window.location.hostname) ||
      window.location.pathname.startsWith("/p/")) return;
  return initializeAppCheck(target, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
}

const check = startAppCheck(app);

// Monitoring only. A blocked provider must not prevent a legitimate request.
export async function appCheckHeaders(): Promise<Record<string, string>> {
  if (!check) return {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      getToken(check),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 2500); }),
    ]);
    return result?.token ? { "X-Firebase-AppCheck": result.token } : {};
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

const auth = getAuth(app);
const db = getFirestore(app);     // Initialize Firestore
if (local && firstLoad && typeof window !== "undefined") {
  connectAuthEmulator(auth,"http://127.0.0.1:9099");
  connectFirestoreEmulator(db,"127.0.0.1",8080);
}
const storage = getStorage(app);   // Initialize Storage

export { app, auth, db, storage }; // Export all instances