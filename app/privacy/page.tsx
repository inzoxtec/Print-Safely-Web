// app/privacy/page.tsx
import React from "react";
import { Metadata } from "next";
import Link from "next/link";
import Header from "@/app/components/Header";
import Footer from "@/app/components/Footer";
import BreadcrumbSchema from "@/app/components/BreadcrumbSchema";

export const metadata: Metadata = {
  title: "Privacy Policy - Client-Side Document Security | SafelyPrint",
  description: "Learn what stays in your browser, what is uploaded when you create a link, and when access ends.",
  alternates: {
    canonical: "https://printsafely.app/privacy",
  },
  openGraph: {
    title: "Privacy Policy - Client-Side Document Security | SafelyPrint",
    description: "Explore the privacy controls for PDF editing, encrypted print links and recipient access.",
    url: "https://printsafely.app/privacy",
    type: "website",
    siteName: "SafelyPrint",
  },
  twitter: {
    card: "summary_large_image",
    title: "Privacy Policy | SafelyPrint",
    description: "How print links, PINs and local PDF tools handle your information.",
  },
};

export default function PrivacyPage() {
  const lastUpdated = "September 5, 2026";

  return (
    <div className="min-h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col justify-between transition-colors duration-300">
      <Header />

      <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <BreadcrumbSchema
          items={[
            { name: "Home", url: "https://printsafely.app" },
            { name: "Privacy Policy", url: "https://printsafely.app/privacy" },
          ]}
        />

        {/* Hero Header */}
        <div className="space-y-3 border-b border-zinc-200 dark:border-zinc-800 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-full text-xs font-semibold">
            <i className="ri-shield-keyhole-line"></i> Privacy First Architecture
          </div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
            Privacy Policy
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Last Updated: <span className="font-semibold text-zinc-700 dark:text-zinc-300">{lastUpdated}</span>
          </p>
        </div>

        {/* Policy Content Body */}
        <div className="space-y-8 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          {/* Summary Box */}
          <div className="p-5 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50 rounded-2xl space-y-2">
            <div className="flex items-center gap-2 font-bold text-blue-900 dark:text-blue-300 text-base">
              <i className="ri-lock-2-line text-lg"></i> Executive Summary: Privacy Safeguards
            </div>
            <p className="text-xs text-blue-800 dark:text-blue-300/90 leading-relaxed">
              At SafelyPrint, your document confidentiality is protected through two core engineering principles:
            </p>
            <ul className="list-disc list-inside space-y-1 text-xs text-blue-800 dark:text-blue-300/90 pl-1">
              <li><strong>Offline PDF Tools:</strong> PDF editing runs in the browser. If you choose to create a print link, the website uploads encrypted files.</li>
              <li><strong>Secure Print Links:</strong>  Documents are encrypted on your device using Web Crypto AES-256 prior to cloud transmission. The website places the package key in the link fragment.</li>
            </ul>
          </div>

          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white text-xs font-black">1</span>
              Local Browser Processing (PDF Toolbox)
            </h2>
            <p>
              When using our PDF tools on <Link href="/#tools-catalog" className="text-blue-600 dark:text-blue-400 hover:underline font-semibold">printsafely.app/tools</Link>, your files are processed directly inside local WebAssembly memory on your device:
            </p>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-zinc-600 dark:text-zinc-400 text-xs">
              <li>No document data is uploaded to remote servers or external databases during PDF utility execution.</li>
              <li>Rendering, vector manipulation, OCR text extraction, and page sorting execute in local browser RAM.</li>
              <li>Sending a file from a tool to the upload form can temporarily store it in the browser. Clear site data on shared computers.</li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white text-xs font-black">2</span>
              Secure Print Link Transmission & Cloud Encryption
            </h2>
            <p>
              When generating a <Link href="/upload" className="text-blue-600 dark:text-blue-400 hover:underline font-semibold">Secure Print Link</Link> to share documents for recipient printing:
            </p>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-zinc-600 dark:text-zinc-400 text-xs">
              <li><strong>Client-Side AES-256 Encryption:</strong> Documents are encrypted on your device using Web Crypto AES-256-GCM prior to cloud dispatch.</li>
              <li><strong>Link keys</strong> The full website link contains a key needed to open the encrypted files. Keep it private.</li>
              <li><strong>Recipient devices</strong> may retain copies, including screenshots, temporary files or print queue data.</li>
              <li><strong>Website sessions</strong> use the time remaining until the expiry chosen by the sender. Opening a link does not restart the timer. Expiry or revocation blocks further server reads. A recipient may already have a copy. Encrypted chunks are queued for deletion, which may be delayed.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white text-xs font-black">3</span>
              Information We Collect & Local Storage
            </h2>
            <p>
              We do not track document content, build user profiles, or sell telemetry data. We use browser storage for features including the following.
            </p>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-zinc-600 dark:text-zinc-400 text-xs">
              <li><strong>Theme Preference:</strong> Saving your preference for Light Mode or Dark Mode (`theme`).</li>
              <li><strong>First-Time Visitor Onboarding:</strong> Storing a flag (`safelyprint_onboarding_seen`) so the tutorial modal does not repeat.</li>
              <li><strong>Local Forwarding Queue:</strong> Temporarily storing processed tool outputs in browser IndexedDB when selecting &quot;Forward to Secure Print Link&quot;.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white text-xs font-black">4</span>
              Third-Party Infrastructure & Extensions
            </h2>
            <p>
              SafelyPrint uses the following services and integrations.
            </p>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-zinc-600 dark:text-zinc-400 text-xs">
              <li>
                <strong>Google AdSense</strong> may display ads on free PDF tool pages. Google and its partners may use cookies, IP addresses and device information to serve and measure ads, including personalized ads based on visits to this and other websites. Learn about{" "}
                <a className="underline" href="https://policies.google.com/technologies/partner-sites">Google’s use of data</a> or manage personalization in{" "}
                <a className="underline" href="https://myadcenter.google.com/">My Ad Center</a>.
              </li>
              <li><strong>Firebase App Check</strong> uses Google reCAPTCHA Enterprise to help detect abuse. Google may process device and browser information for this purpose. See the <a className="underline" href="https://policies.google.com/privacy">Google Privacy Policy</a> and <a className="underline" href="https://policies.google.com/terms">Terms of Service</a>.</li>
              <li><strong>Cloud Firestore</strong> stores encrypted website packages, file sizes, owner IDs, PIN verifiers and access counts. A PIN is sent to the server for verification. Share it separately from the link.</li>
              <li><strong>SafelyPrint Chrome Extension:</strong> Interfaces directly with Windows hardware printers (`win32print`) without saving spool copies to local disk.</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-6">
            <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white text-xs font-black">5</span>
              Contact Privacy Team
            </h2>
            <p>
              If you have any questions regarding our privacy architecture or technical safeguards, please reach out:
            </p>
            <div className="p-4 bg-zinc-100 dark:bg-zinc-900 rounded-xl border border-zinc-200/60 dark:border-zinc-800 text-xs font-mono text-zinc-800 dark:text-zinc-200">
              Email: privacy@printsafely.app | support@printsafely.app
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
