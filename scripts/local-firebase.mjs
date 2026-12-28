import {spawn} from "node:child_process";
import {createRequire} from "node:module";
const require = createRequire(import.meta.url);
const test = process.argv[2] === "test";
const env = {
  ...process.env,
  NEXT_PUBLIC_FIREBASE_EMULATORS:"true",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID:"demo-safelyprint",
  NEXT_PUBLIC_FIREBASE_API_KEY:"demo-local-only",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:"demo-safelyprint.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:"demo-safelyprint.appspot.com",
  NEXT_PUBLIC_FIREBASE_APP_ID:"1:123456789:web:demo",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:"123456789",
  GOOGLE_APPLICATION_CREDENTIALS:"", FIREBASE_ADMIN_JSON:"",
  FIRESTORE_EMULATOR_HOST:"127.0.0.1:8080",
  FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099",
  GCLOUD_PROJECT:"demo-safelyprint",
  REWARDS_OWNER_EMAIL:"owner@example.invalid",REWARDS_OWNER_UID:"",
  REWARDS_ENABLED:"true", DOC_CONVERTER_URL:""
};
const child = spawn(process.execPath,test ? ["scripts/test-firebase.mjs"] :
  [require.resolve("next/dist/bin/next"),"dev","--hostname","127.0.0.1","--port","3126"],
  {stdio:"inherit",env});
child.on("exit",code=>process.exitCode=code??1);
