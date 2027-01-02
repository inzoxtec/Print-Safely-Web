import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader:false,
  async headers(){
    const common=[
      {key:"Referrer-Policy",value:"no-referrer"},
      {key:"X-Content-Type-Options",value:"nosniff"},
      {key:"X-Frame-Options",value:"DENY"},
      {key:"Cross-Origin-Opener-Policy",value:"same-origin-allow-popups"},
      {key:"Permissions-Policy",value:"camera=(), microphone=(), display-capture=(), geolocation=(self), usb=()"},
      {key:"Content-Security-Policy",value:"frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; script-src-attr 'none'"},
    ];
    const api=[
      {key:"X-Robots-Tag",value:"noindex, nofollow, noarchive"},
      {key:"Cache-Control",value:"private, no-store"},
      {key:"Cross-Origin-Resource-Policy",value:"same-origin"},
    ];
    return [
      {source:"/:path*",headers:common},
      {source:"/api/:path*",headers:api},
    ];
  },
};

export default nextConfig;
