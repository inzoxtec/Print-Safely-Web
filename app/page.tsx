// app/page.tsx
import { Metadata } from "next";
import HomePageClient from "./HomePageClient";
import BreadcrumbSchema from "@/app/components/BreadcrumbSchema";

export const metadata: Metadata = {
  title: "SafelyPrint - Secure Print Link Generator & Offline PDF Toolbox",
  description: "Edit PDFs in your browser and share encrypted print links with a six-digit PIN, opening limit and expiry.",
  keywords: [
    "secure printing",
    "one-time print link",
    "pdf tools offline",
    "client-side pdf merger",
    "print shop security",
    "next.js 16 pdf tools",
    "google firebase encrypted document storage",
    "chrome extension hardware print",
    "merge pdf offline",
    "sign pdf free",
    "delete pdf pages"
  ],
  alternates: {
    canonical: "https://printsafely.app",
  },
  openGraph: {
    title: "SafelyPrint - Secure Print Link Generator & Offline PDF Toolbox",
    description: "Share a time-limited print link with anyone via WhatsApp, email or any messaging app. Send the six-digit PIN separately.",
    url: "https://printsafely.app",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "SafelyPrint Secure Document Sandbox"
      }
    ]
  }
};

export default function Page() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "SafelyPrint",
    "operatingSystem": "All",
    "applicationCategory": "SecurityApplication",
    "description": "Browser-based PDF tools and encrypted print links with a separate PIN.",
    "softwareRequirements": "Modern Web Browser",
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "USD"
    }
  };

  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: "Home", url: "https://printsafely.app" },
        ]}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g,"\\u003c") }}
      />
      <HomePageClient />
    </>
  );
}