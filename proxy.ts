import {createHash,randomBytes} from "node:crypto";
import {NextResponse,type NextRequest} from "next/server";
import {themeInit} from "@/lib/theme-init";
import {pageZone} from "@/lib/page-zone";

const themeHash=createHash("sha256").update(themeInit).digest("base64");
const googleScripts="https://apis.google.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/";
const authDomain=process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
const authFrame=authDomain && /^[a-z0-9.-]+$/i.test(authDomain) ? "https://"+authDomain : "";

export function proxy(request:NextRequest){
  const viewer=pageZone(request.nextUrl.pathname)==="viewer";
  const nonce=randomBytes(18).toString("base64");
  const dev=process.env.NODE_ENV==="development";
  const csp=[
    "default-src 'self'",
    "script-src 'self' 'nonce-"+nonce+"' 'sha256-"+themeHash+"'"+(viewer?"":" "+googleScripts)+(dev?" 'unsafe-eval'":""),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:"+(viewer?"":" https://*.googleusercontent.com https://www.gstatic.com https://www.google.com"),
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "connect-src 'self' blob:"+(viewer?"":" https://*.googleapis.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/")+
      (dev?" ws: wss: http://127.0.0.1:9099 http://127.0.0.1:8080":""),
    viewer?"frame-src 'none'":"frame-src 'self' "+authFrame+" https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
    "frame-ancestors 'none'","base-uri 'none'","object-src 'none'","form-action 'self'"
  ].join("; ");
  const headers=new Headers(request.headers);
  headers.set("Content-Security-Policy",csp);
  const response=NextResponse.next({request:{headers}});
  response.headers.set("Content-Security-Policy",csp);
  response.headers.set("Cache-Control","private, no-store");
  response.headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
  return response;
}

export const config={
  matcher:["/p/:path*","/admin/:path*","/dashboard/:path*","/shop/:path*","/upload/:path*",
    "/login/:path*","/signup/:path*","/forgot-password/:path*","/reset-password/:path*","/rewards/:path*"]
};
