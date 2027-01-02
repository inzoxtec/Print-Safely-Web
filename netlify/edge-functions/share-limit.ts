// A 20-file transfer can use 320 chunks. Leave room for an upload and a download.
export default function shareLimit(){ return; }

export const config = {
  path: "/api/shares",
  rateLimit: {
    windowLimit: 900,
    windowSize: 60,
    aggregateBy: ["ip", "domain"]
  }
};
