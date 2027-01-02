import { Metadata } from "next";
import UploadClient from "./UploadClient";

export const metadata: Metadata = {
  title: "Secure Document Link Generator - Private Sharing | SafelyPrint",
  description: "Create an encrypted print link with a six-digit PIN, opening limit and expiry.",
  keywords: [
    "secure document sharing",
    "docsend alternative",
    "print safe document sharing",
    "one time print link",
    "print link expiry",
    "secure document link",
    "PIN-protected print links",
    "time-limited document link"
  ],
  alternates: {
    canonical: "https://printsafely.app/upload",
  },
  openGraph: {
    title: "Secure Document Link Generator - Private Sharing | SafelyPrint",
    description: "Create an encrypted print link with a six-digit PIN, opening limit and expiry.",
    url: "https://printsafely.app/upload",
    type: "website",
    siteName: "SafelyPrint",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "SafelyPrint Secure Document Link Generator" }]
  },
  twitter: {
    card: "summary_large_image",
    title: "Secure Document Link Generator - Private Sharing | SafelyPrint",
    description: "Create an encrypted print link with a six-digit PIN, opening limit and expiry."
  }
};

export default function Page() {
  return <UploadClient />;
}