import type { App } from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";

// Only record a fixed status and route. Never log headers, user IDs or request data.
export async function monitorAppCheck(app: App, request: Request, route: "membership" | "shares" | "owner") {
  if (app.options.projectId !== "print-safely") return;
  const token = request.headers.get("X-Firebase-AppCheck");
  let status = "missing";
  if (token) {
    try {
      const claims = await getAppCheck(app).verifyToken(token);
      status = claims.appId === process.env.NEXT_PUBLIC_FIREBASE_APP_ID ? "verified" : "unexpected-app";
    } catch {
      status = "verification-failed";
    }
  }
  console.info("App Check", route, status);
}
