// Pass through to Next.js. Netlify applies the limit before invoking the handler.
export default function apiLimit(){ return; }

export const config = {
  path: "/api/*",
  excludedPath: "/api/shares",
  rateLimit: {
    windowLimit: 150,
    windowSize: 60,
    aggregateBy: ["ip", "domain"]
  }
};
