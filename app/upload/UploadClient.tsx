// app/upload/UploadClient.tsx
"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, setDoc, query, where, getDocs, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { membership } from "@/lib/membership";
import { plans, useServerPlans } from "@/lib/plans";
import { useAuth } from "@/context/AuthContext";
import { compressImage, encryptFile, chunkString } from "@/lib/crypto";
import Link from "next/link";
import ToolSeoSection from "@/app/components/ToolSeoSection";
import ToolSeoSchema from "@/app/components/ToolSeoSchema";
import BreadcrumbSchema from "@/app/components/BreadcrumbSchema";

interface UploadedFileMetadata {
  name: string;
  type: string;
  keyString: string;
  ivString: string;
  totalChunks: number;
}

export default function UploadClient() {
  const { user, usage, isPremium, loading: authLoading } = useAuth();
  const router = useRouter();

  const maxFiles = useServerPlans ? usage.files : isPremium ? 20 : 5;

  // File lists state
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);

  // 2. Load forwarded files from IndexedDB (Bypasses the 5MB sessionStorage quota limit!)
  useEffect(() => {
    const retrieveForwardedFile = async () => {
      const openDb = (): Promise<IDBDatabase> => {
        return new Promise((resolve) => {
          const request = indexedDB.open("SafelyPrintDB", 1);
          request.onupgradeneeded = (e: any) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains("forwarded_files")) {
              db.createObjectStore("forwarded_files");
            }
          };
          request.onsuccess = (e: any) => resolve(e.target.result);
          request.onerror = () => resolve(null as any);
        });
      };

      try {
        const dbInstance = await openDb();
        if (!dbInstance) return;
        
        const transaction = dbInstance.transaction("forwarded_files", "readonly");
        const store = transaction.objectStore("forwarded_files");

        const data: any = await new Promise((resolve) => {
          const getRequest = store.get("active_forward");
          getRequest.onsuccess = () => resolve(getRequest.result);
          getRequest.onerror = () => resolve(null);
        });

        if (data && data.blob) {
          const forwardedFile = new File([data.blob], data.name, { type: data.type });
          setFiles((prev) => (prev.length === 0 ? [forwardedFile] : prev));

          // Clear database record only once user is authenticated so it persists across login redirects!
          if (user) {
            const deleteTransaction = dbInstance.transaction("forwarded_files", "readwrite");
            deleteTransaction.objectStore("forwarded_files").delete("active_forward");
          }
        }
      } catch (err) {
        console.warn("IndexedDB recovery failed:", err);
      }
    };

    retrieveForwardedFile();
  }, [user]);

  // Configuration States
  const [expirationHours, setExpirationHours] = useState("24");
  const [printLimit, setPrintLimit] = useState(1);
  const [usePin, setUsePin] = useState(false);
  const [pinCode, setPinCode] = useState("");
  const [useBlur, setUseBlur] = useState(false); // Screen Blur Preference

  // Upload/Status States
  const [uploading, setUploading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [currentFileIndex, setCurrentFileIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);
  const [generatedLink, setGeneratedLink] = useState("");
  const [copied, setCopied] = useState(false);

  // 1. Redirect if not logged in
  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
    }
  }, [user, authLoading, router]);

  // 2. Lazy Client-side Expiry Clean-up
  useEffect(() => {
    if (!user) return;

    const runExpiredCleanup = async () => {
      try {
        const now = new Date();
        const q = query(
          collection(db, "documents"),
          where("ownerUid", "==", user.uid),
          where("status", "==", "active")
        );

        const querySnapshot = await getDocs(q);
        
        querySnapshot.forEach(async (documentDoc) => {
          const data = documentDoc.data();
          const expiresAt = data.expiresAt?.toDate ? data.expiresAt.toDate() : new Date(data.expiresAt);

          if (now > expiresAt) {
            const docId = data.docId;
            console.log(`Cleaning up expired print link: ${docId}`);

            // Delete all chunk documents for this expired package
            const deletePromises: Promise<any>[] = [];
            data.files.forEach((file: any, fileIndex: number) => {
              for (let chunkIndex = 0; chunkIndex < file.totalChunks; chunkIndex++) {
                const chunkRef = doc(db, "documents", docId, "chunks", `${fileIndex}_${chunkIndex}`);
                deletePromises.push(deleteDoc(chunkRef));
              }
            });
            await Promise.all(deletePromises);

            // Erase keys and set status to expired
            const clearedFiles = data.files.map((file: any) => ({
              name: file.name,
              type: file.type,
              totalChunks: 0,
              keyString: "",
              ivString: ""
            }));

            await setDoc(doc(db, "documents", docId), {
              ...data,
              status: "expired",
              files: clearedFiles
            }, { merge: true });
          }
        });
      } catch (err) {
        console.error("Lazy cleanup error: ", err);
      }
    };

    runExpiredCleanup();
  }, [user]);

  // File Drag & Drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files) {
      addFilesToList(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      addFilesToList(Array.from(e.target.files));
    }
  };

  const addFilesToList = (incomingFiles: File[]) => {
    setError("");
    setShowUpgradePrompt(false);

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ];

    const validFiles: File[] = [];

    for (const f of incomingFiles) {
      if (!allowedTypes.includes(f.type)) {
        setError("Invalid format. Only PDF, images (JPG/PNG/WebP), and Word (DOCX) files are allowed.");
        continue;
      }
      if (f.size > 10 * 1024 * 1024) {
        setError("File is too large. Maximum file size is 10MB.");
        continue;
      }
      validFiles.push(f);
    }

    if (files.length + validFiles.length > maxFiles) {
      if (!isPremium) {
        setShowUpgradePrompt(true); // Trigger upgrade promotion banner
      } else {
        setError(`Upload limit reached! You can upload a maximum of ${maxFiles} files at once.`);
      }
      return;
    }

    setFiles((prev) => [...prev, ...validFiles]);
  };

  const removeFile = (indexToRemove: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setShowUpgradePrompt(false);
  };

  // Process & Chunked Upload to Firestore Logic
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) return;
    if (!user) {
      router.push("/login?redirectTo=/upload&reason=forwarded_file");
      return;
    }

    setError("");
    if (usePin && !/^\d{4,6}$/.test(pinCode)) return setError("Enter a 4 to 6 digit PIN.");
    if (files.length > maxFiles) return setError("Too many files for your current plan.");
    if (useServerPlans && !usage.available) return setError("No links left. Your next reset is " + new Date(usage.reset).toLocaleString());
    setUploading(true);
    setProgress(0);

    const filesMetadataArray: UploadedFileMetadata[] = [];
    const docId = doc(collection(db, "documents")).id;

    try {
      if (useServerPlans) {
        const {usage: verified} = await membership(user,"status");
        if (!verified.available || files.length > verified.files) throw new Error("Check your remaining links and file limit.");
      }
      // Step 1: Client-side Image compression for files > 1.5MB
      const processedFilesBlobs: Blob[] = [];

      setOptimizing(true);
      for (let i = 0; i < files.length; i++) {
        setCurrentFileIndex(i);
        const currentFile = files[i];
        let finalBlob: Blob = currentFile;

        if (currentFile.type.startsWith("image/") && currentFile.size > 1.5 * 1024 * 1024) {
          finalBlob = await compressImage(currentFile);
        }
        processedFilesBlobs.push(finalBlob);
      }
      setOptimizing(false);

      // Step 2: Encrypt and upload chunks to Firestore subcollection
      let chunksUploadedSoFar = 0;
      
      for (let fileIndex = 0; fileIndex < processedFilesBlobs.length; fileIndex++) {
        setCurrentFileIndex(fileIndex);
        const fileBlob = processedFilesBlobs[fileIndex];
        const originalFile = files[fileIndex];

        // Encrypt locally inside JS using AES-256
        const { encryptedDataStr, keyString, ivString } = await encryptFile(fileBlob);

        // Split base64 encrypted data string into ~900KB chunks
        const fileChunks = chunkString(encryptedDataStr);

        const chunkPromises = fileChunks.map((chunk, chunkIndex) => {
          const chunkRef = doc(db, "documents", docId, "chunks", `${fileIndex}_${chunkIndex}`);
          return setDoc(chunkRef, {
            fileIndex: fileIndex,
            chunkIndex: chunkIndex,
            data: chunk
          });
        });

        await Promise.all(chunkPromises);
        chunksUploadedSoFar += fileChunks.length;
        setProgress(Math.min(99, Math.round((chunksUploadedSoFar / (files.length * 2)) * 100)));

        // Keep metadata parameters (Key, IV vectors, chunk counts)
        filesMetadataArray.push({
          name: originalFile.name,
          type: originalFile.type,
          keyString: keyString,
          ivString: ivString,
          totalChunks: fileChunks.length
        });
      }

      const pin = usePin ? pinCode : null;
      if (useServerPlans) {
        await membership(user,"publish",{
          id:docId, files:filesMetadataArray, hours:Number(expirationHours),
          printLimit, pin, blur:useBlur,
        });
      } else {
        // Preserve the shared app's existing document structure and timestamp types.
        const createdAt = new Date();
        const expiresAt = new Date(createdAt.getTime()+Math.round(Number(expirationHours)*60)*60000);
        await setDoc(doc(db,"documents",docId),{
          docId,ownerUid:user.uid,files:filesMetadataArray,createdAt,expiresAt,
          printLimit,printCount:0,pinCode:pin,blurEnabled:useBlur,status:"active",
        });
      }

      setProgress(100);
      const shareLink = `${window.location.origin}/p/${docId}`;
      setGeneratedLink(shareLink);
      setUploading(false);
    } catch (err: any) {
      console.error("Upload failure: ", err);
      setError(err instanceof Error ? err.message : "Could not create a link. Please try again.");
      setUploading(false);
      setOptimizing(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const resetForm = () => {
    setFiles([]);
    setGeneratedLink("");
    setPinCode("");
    setUsePin(false);
    setUseBlur(false);
    setProgress(0);
    setError("");
    setShowUpgradePrompt(false);
  };

  const downloadQRCode = () => {
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(generatedLink)}`;
    const link = document.createElement("a");
    link.href = qrUrl;
    link.target = "_blank";
    link.download = "safelyprint_qr.png";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getFilePreview = (file: File) => {
    if (file.type.startsWith("image/")) {
      return URL.createObjectURL(file);
    }
    return "";
  };

  if (authLoading) return null;

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-gradient-to-br from-blue-50/50 via-zinc-50 to-blue-100/30 dark:from-zinc-950 dark:via-zinc-900 dark:to-blue-950/20 px-4 py-12 transition-colors duration-300">
      <div className="w-full max-w-lg bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md border border-zinc-200/50 dark:border-zinc-800/50 shadow-2xl rounded-2xl p-8 space-y-6">
        <BreadcrumbSchema
          items={[
            { name: "Home", url: "https://printsafely.app" },
            { name: "Secure Link Generator", url: "https://printsafely.app/upload" },
          ]}
        />
        
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 p-3 text-sm dark:bg-blue-950">
          <span>{useServerPlans ? plans[usage.plan].name : isPremium ? "Premium" : "Free"} · {maxFiles} documents per link{useServerPlans && " · "+usage.available+" links left"}</span>
          <Link className="font-bold text-blue-600 dark:text-blue-300" href="/pricing">View plans</Link>
        </div>

        {/* Header */}
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Secure Link Generator
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Upload files and share a one-time print link & QR Code
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-red-50 dark:bg-red-955/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {showUpgradePrompt && (
          <div role="alert" className="rounded-xl bg-blue-50 p-4 text-sm dark:bg-blue-950">
            This plan allows {maxFiles} documents per link. Select fewer files or{" "}
            <Link href="/pricing" className="font-bold underline">compare passes and plans</Link>.
          </div>
        )}

        {generatedLink ? (
          <div className="space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-blue-50/50 dark:bg-blue-950/10 border border-blue-200 dark:border-blue-800 rounded-xl p-5 text-center flex flex-col items-center gap-4">
              
              <div className="flex flex-col items-center gap-2">
                <img 
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(generatedLink)}`}
                  alt="Print QR Code"
                  className="w-36 h-36 border border-zinc-200 dark:border-zinc-800 p-2 rounded-xl bg-white shadow-sm"
                />
                <button
                  type="button"
                  onClick={downloadQRCode}
                  className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Download QR Code
                </button>
              </div>

              <div className="text-center space-y-1">
                <span className="text-sm font-semibold text-blue-600 dark:text-blue-400 block">
                  Link & QR Generated!
                </span>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Printer shop can scan the QR code or visit the link to print. Link self-destructs after printing.
                </p>
              </div>

              <div className="w-full flex gap-2 items-center bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 rounded-lg mt-1">
                <input
                  type="text"
                  readOnly
                  value={generatedLink}
                  className="flex-1 text-xs bg-transparent outline-none text-zinc-800 dark:text-zinc-200"
                />
                <button
                  onClick={copyToClipboard}
                  className="px-3 py-1 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 transition"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
            </div>

            <div className="flex gap-4">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Here is my document link to print: ${generatedLink}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 text-center bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-xl text-sm transition-all"
              >
                Share via WhatsApp
              </a>
              <button
                onClick={resetForm}
                className="flex-1 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-semibold py-2.5 rounded-xl text-sm transition-all"
              >
                New Upload
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleUploadSubmit} className="space-y-6">
            
            {/* Drag and Drop Box */}
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                dragActive 
                  ? "border-blue-500 bg-blue-50/20 dark:bg-blue-950/10" 
                  : "border-zinc-200 dark:border-zinc-800 hover:border-blue-400"
              }`}
              onClick={() => document.getElementById("file-input")?.click()}
            >
              <input
                id="file-input"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={handleFileChange}
              />
              <div className="space-y-2">
                <div className="flex justify-center text-zinc-400">
                  <svg className="h-12 w-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    Select or drag multiple files
                  </p>
                  <p className="text-xs text-zinc-500">
                    PDF, DOCX, JPG, WebP, PNG (Max {maxFiles} files, up to 10MB each)
                  </p>
                </div>
              </div>
            </div>

            {/* Premium File Preview Grid */}
            {files.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 block mb-1">
                  Files to Upload ({files.length}/{maxFiles})
                </span>
                
                <div className="grid grid-cols-3 gap-3 max-h-60 overflow-y-auto pr-1">
                  {files.map((f, index) => {
                    const isImg = f.type.startsWith("image/");
                    const imgUrl = isImg ? getFilePreview(f) : "";

                    return (
                      <div 
                        key={index}
                        className="group relative h-24 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 overflow-hidden flex flex-col justify-between p-2 text-[10px]"
                      >
                        {isImg ? (
                          <img 
                            src={imgUrl} 
                            alt={f.name} 
                            className="absolute inset-0 w-full h-full object-cover z-0 opacity-70 group-hover:scale-105 transition-transform" 
                          />
                        ) : (
                          <div className="absolute inset-0 z-0 flex flex-col items-center justify-center bg-zinc-100 dark:bg-zinc-900">
                            <span className="text-3xl">
                              {f.type === "application/pdf" ? "📄" : "📝"}
                            </span>
                            <span className="text-[9px] font-bold mt-1 px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                              {f.type === "application/pdf" ? "PDF" : "DOCX"}
                            </span>
                          </div>
                        )}

                        <div className="relative z-10 w-full bg-black/60 backdrop-blur-[1px] p-1 rounded text-white truncate font-medium">
                          {f.name}
                        </div>

                        <div className="relative z-10 w-fit bg-zinc-900/80 p-0.5 rounded text-[8px] text-white self-start">
                          {(f.size / 1024 / 1024).toFixed(1)}MB
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFile(index)}
                          className="absolute top-1 right-1 z-20 h-5 w-5 bg-red-600 text-white rounded-full flex items-center justify-center font-bold shadow hover:bg-red-700 transition"
                        >
                          &times;
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Custom Expiry and Print Limits */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                  Expiry Duration
                </label>
                <select
                  value={expirationHours}
                  onChange={(e) => setExpirationHours(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-sm rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                >
                  <option value="0.0166">1 Minute (Testing)</option>
                  <option value="0.0833">5 Minutes (Testing)</option>
                  <option value="1">1 Hour</option>
                  <option value="3">3 Hours</option>
                  <option value="6">6 Hours</option>
                  <option value="9">9 Hours</option>
                  <option value="12">12 Hours</option>
                  <option value="18">18 Hours</option>
                  <option value="24">24 Hours (1 Day)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                  Print Limit (Attempts)
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={printLimit}
                  onChange={(e) => setPrintLimit(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-3 py-2 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-sm rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                />
              </div>
            </div>

            {/* Security configuration options (PIN & Blur Previews) */}
            <div className="border-t border-zinc-200/50 dark:border-zinc-800/50 pt-4 space-y-4">
              
              {/* Optional Security PIN */}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 block">Enable Link Security PIN</span>
                  <span className="text-[10px] text-zinc-400">Require a passcode to view files</span>
                </div>
                <input
                  type="checkbox"
                  checked={usePin}
                  onChange={(e) => setUsePin(e.target.checked)}
                  className="h-4 w-4 text-blue-600 rounded border-zinc-300 focus:ring-blue-500 cursor-pointer"
                />
              </div>

              {usePin && (
                <input
                  type="password"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="Set 4-6 digit numeric PIN"
                  className="w-full px-3 py-2 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-sm rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                />
              )}

              {/* Blur Document Previews Checkbox */}
              <div className="flex items-center justify-between border-t border-zinc-200/30 pt-4">
                <div>
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 block">Blur Document Previews</span>
                  <span className="text-[10px] text-zinc-400">Blurs document text on screen to block screenshotting</span>
                </div>
                <input
                  type="checkbox"
                  checked={useBlur}
                  onChange={(e) => setUseBlur(e.target.checked)}
                  className="h-4 w-4 text-blue-600 rounded border-zinc-300 focus:ring-blue-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Upload Button or Progress Indicator */}
            {uploading ? (
              <div className="space-y-2">
                <div className="w-full bg-zinc-200 dark:bg-zinc-800 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full transition-all duration-150" 
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="text-center text-xs text-zinc-500 font-semibold">
                  {optimizing 
                    ? `Optimizing document quality...` 
                    : `Securely chunking & uploading file ${currentFileIndex + 1} of ${files.length} (${progress}% overall)`
                  }
                </div>
              </div>
            ) : (
              <button
                type="submit"
                disabled={files.length === 0}
                className="w-full bg-blue-600 hover:bg-blue-700 active:scale-[0.98] disabled:opacity-50 disabled:scale-100 text-white font-semibold py-3 rounded-xl shadow-lg shadow-blue-500/20 dark:shadow-none hover:shadow-blue-500/30 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {!user ? (
                  <>
                    <i className="ri-lock-2-line"></i>
                    Sign in to Generate Print Link & QR Code
                  </>
                ) : (
                  "Generate Print Link & QR Code"
                )}
              </button>
            )}
          </form>
        )}
      </div>

      {/* SEO Section & Schema for Secure Document Link Generation */}
      <ToolSeoSection
        title="Secure Document Sharing - Print-Only Links & Leak Protection"
        subtitle="Protect sensitive documents when printing at public print shops, client offices, or university centers. Generate self-destructing, print-only links with zero downloads."
        steps={[
          { title: "Upload & Encrypt", desc: "Files are encrypted locally on your device using AES-256 military-grade encryption." },
          { title: "Configure Security", desc: "Set print attempt limits, expiry duration, security PIN passcodes, or screen blur shields." },
          { title: "Share Print Link & QR", desc: "Send the secure URL or QR code to the printer shop. Documents destruct after printing." }
        ]}
        features={[
          { icon: "🛡️", title: "No Local File Downloads", desc: "Prevents print shops from saving your original PDF or document to their local disk." },
          { icon: "🔐", title: "AES-256 Client Encryption", desc: "Your document keys are split and encrypted on your client device before transmission." },
          { icon: "⌛", title: "Self-Destructing Links", desc: "Links automatically expire after a set time or after maximum print attempts are reached." }
        ]}
        faqs={[
          { question: "How does SafelyPrint prevent file downloads at print shops?", answer: "SafelyPrint renders document pages directly into HTML5 canvas elements within a restricted print viewer. Browser download buttons, right-click saving, and developer inspections are disabled." },
          { question: "Can I set a PIN password for my print links?", answer: "Yes! You can enable optional numeric PIN passcodes to ensure only authorized recipients can view and print your files." },
          { question: "What happens after the document is printed?", answer: "Once the document package reaches its maximum allowed print attempts, all encrypted file segments are permanently purged from the database." }
        ]}
      />

      <ToolSeoSchema
        name="Secure Document Link Generator"
        description="Share sensitive documents safely with print-only links. Prevent file downloads and PDF saving at print shops with client-side AES-256 encryption."
        url="https://printsafely.app/upload"
        steps={[
          "Upload your PDF, DOCX, or Image files into the secure generator.",
          "Set print limits, PIN protection, or blur shields.",
          "Share the generated print link or QR code with the printing shop."
        ]}
        faqs={[
          { question: "How does SafelyPrint prevent file downloads at print shops?", answer: "SafelyPrint renders document pages directly into HTML5 canvas elements within a restricted print viewer. Browser download buttons, right-click saving, and developer inspections are disabled." },
          { question: "Can I set a PIN password for my print links?", answer: "Yes! You can enable optional numeric PIN passcodes to ensure only authorized recipients can view and print your files." },
          { question: "What happens after the document is printed?", answer: "Once the document package reaches its maximum allowed print attempts, all encrypted file segments are permanently purged from the database." }
        ]}
      />
    </div>
  );
}
