export const ADS_CONFIG = {
  client: process.env.NEXT_PUBLIC_ADSENSE_PUB_ID || "ca-pub-7430250170273873",
  slot: process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR || "4625621153",
  isTestMode: process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ADSENSE_TEST === "true",
};

export function canServeAds(host: string) {
  return !ADS_CONFIG.isTestMode &&
    (host === "safelyprint.com" || host === "www.safelyprint.com") &&
    /^ca-pub-\d{16}$/.test(ADS_CONFIG.client) &&
    /^\d{10}$/.test(ADS_CONFIG.slot) &&
    ADS_CONFIG.slot !== "1234567890";
}
