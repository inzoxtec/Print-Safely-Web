// app/upload/UploadClient.tsx
"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {takeFile} from "@/lib/forward-file";
import {share} from "@/lib/share-client";
import {QRCodeCanvas} from "qrcode.react";
import { membership } from "@/lib/membership";
import { plans } from "@/lib/plans";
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

function LocalPreview({file}:{file:File}){
  const preview=React.useRef<HTMLImageElement>(null);
  useEffect(()=>{
    const url=URL.createObjectURL(file);
    if(preview.current)preview.current.src=url;
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  return <img ref={preview} alt={file.name} className="absolute inset-0 w-full h-full object-cover z-0 opacity-70 group-hover:scale-105 transition-transform"/>;
}

export default function UploadClient() {
  const {user}=useAuth();
  return <AccountUpload key={user?.uid??"guest"}/>;
}

function AccountUpload() {
  const mounted=React.useRef(false);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false};
  },[]);
  const { user, usage, planUnavailable, isPremium, loading: authLoading } = useAuth();
  const router = useRouter();

  const maxFiles = usage.files;

  // File lists state
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);

  useEffect(()=>{
    if(!user)return;
    let active=true;
    // Defer consumption until the mounted effect survives React development remounts.
    const timer=setTimeout(()=>{
      takeFile(user.uid).then(file=>{
        if(active&&file)setFiles(prev=>prev.length?prev:[file]);
      }).catch(()=>{if(active)setError("Unable to restore the forwarded file. Select it again.")});
    },0);
    return ()=>{active=false;clearTimeout(timer)};
  },[user]);

  // Configuration States
  const [expirationHours, setExpirationHours] = useState("24");
  const [printLimit, setPrintLimit] = useState(1);
  const [pinCode, setPinCode] = useState("");
  const [useBlur, setUseBlur] = useState(false); // Screen Blur Preference

  // Upload/Status States
  const [uploading, setUploading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [currentFileIndex, setCurrentFileIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);
  const [expiresAt,setExpiresAt]=useState<number>();
  const [generatedLink, setGeneratedLink] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(()=>{
    if(!generatedLink || !expiresAt)return;
    const clearExpired=()=>{
      if(Date.now()<expiresAt)return;
      setGeneratedLink("");
      setExpiresAt(undefined);
      setCopied(false);
      setProgress(0);
      setError("This link has expired. Select your files to create a new link.");
    };
    const timer=setTimeout(clearExpired,Math.max(0,expiresAt-Date.now()));
    window.addEventListener("pageshow",clearExpired);
    document.addEventListener("visibilitychange",clearExpired);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("pageshow",clearExpired);
      document.removeEventListener("visibilitychange",clearExpired);
    };
  },[generatedLink,expiresAt]);

  // 1. Redirect if not logged in
  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
    }
  }, [user, authLoading, router]);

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
      e.target.value="";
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
      if (!f.size || f.size > 10 * 1024 * 1024) {
        setError("Choose a non-empty file up to 10 MB.");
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
    if (uploading || files.length === 0) return;
    if (!user) {
      router.push("/login?redirectTo=/upload&reason=forwarded_file");
      return;
    }

    setError("");
    if (!/^\d{6}$/.test(pinCode)) return setError("Enter a six-digit PIN.");
    if (files.length > maxFiles) return setError("Too many files for your current plan.");
    if(planUnavailable)return setError("Plan unavailable. Please retry before uploading.");
    if (!usage.available) return setError("No links left. Your next reset is " + new Date(usage.reset).toLocaleString());
    setUploading(true);
    setProgress(0);

    const filesMetadataArray: UploadedFileMetadata[] = [];
    let docId = "";

    try {
      const {usage: verified} = await membership(user,"status");
      if (!verified.available || files.length > verified.files) {
        window.dispatchEvent(new Event("membership-changed"));
        throw new Error("Your allowance changed. Check the updated file and link limits.");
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

      if(!mounted.current)return;
      const draft=await share("begin",{sizes:processedFilesBlobs.map(f=>f.size),hours:Number(expirationHours),
        printLimit,pin:pinCode,blur:useBlur},user);
      docId=draft.id;
      let chunksUploadedSoFar = 0;
      
      for (let fileIndex = 0; fileIndex < processedFilesBlobs.length; fileIndex++) {
        setCurrentFileIndex(fileIndex);
        const fileBlob = processedFilesBlobs[fileIndex];
        const originalFile = files[fileIndex];

        // Encrypt locally inside JS using AES-256
        const { encryptedDataStr, keyString, ivString } = await encryptFile(fileBlob);

        // Split base64 encrypted data string into ~900KB chunks
        const fileChunks = chunkString(encryptedDataStr);

        for(let part=0;part<fileChunks.length;part++){
          if(!mounted.current)throw Error("Upload interrupted.");
          await share("part",{id:docId,index:fileIndex,part,data:fileChunks[part]},user);
          chunksUploadedSoFar++;
        }
        setProgress(Math.min(99, Math.round((chunksUploadedSoFar / (files.length * 2)) * 100)));

        // Keep metadata parameters (Key, IV vectors, chunk counts)
        filesMetadataArray.push({
          name: originalFile.name.slice(0,255),
          type: fileBlob.type,
          keyString: keyString,
          ivString: ivString,
          totalChunks: fileChunks.length
        });
      }

      // Encrypt file keys and names before publishing. Only the recipient gets the wrapping key.
      const sealed=await encryptFile(new Blob([JSON.stringify(filesMetadataArray)]));
      if(!mounted.current)throw Error("Upload interrupted.");
      const published=await membership(user,"publish",{id:docId,manifest:sealed.encryptedDataStr,iv:sealed.ivString});
      const fragment=new URLSearchParams({key:sealed.keyString,access:draft.token});
      setExpiresAt(published.expiresAt);
      setGeneratedLink(window.location.origin+"/p/"+docId+"#"+fragment.toString());
      setProgress(100);
      setPinCode("");
      setFiles([]);
      setUploading(false);
    } catch (err: any) {
      if(docId)await share("cancel",{id:docId},user).catch(()=>{});
      setError(err instanceof Error ? err.message : "Could not create a link. Please try again.");
      setUploading(false);
      setOptimizing(false);
    }
  };

  const copyToClipboard = async () => {
    try{await navigator.clipboard.writeText(generatedLink)}
    catch{setError("Select the full link and copy it manually.");return}
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const resetForm = () => {
    setFiles([]);
    setGeneratedLink("");
    setExpiresAt(undefined);
    setCopied(false);
    setPinCode("");

    setUseBlur(false);
    setProgress(0);
    setError("");
    setShowUpgradePrompt(false);
  };

  const downloadQRCode = () => {
    const canvas=document.getElementById("private-qr") as HTMLCanvasElement|null;
    if(!canvas)return;
    const qrUrl=canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = qrUrl;

    link.download = "safelyprint_qr.png";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (authLoading || !user) return null;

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
          <span>{planUnavailable?"Unable to verify plan. Uploads paused.":plans[usage.plan].name+" · "+maxFiles+" documents per link · "+usage.available+" links left"}</span>
          <Link className="font-bold text-blue-600 dark:text-blue-300" href="/pricing">View plans</Link>
        </div>

        {/* Header */}
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Secure Link Generator
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Create a private print link and QR code
          </p>
        </div>

        {!generatedLink && !planUnavailable && !usage.available && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">No links left. Your allowance refreshes or ends on {new Date(usage.reset).toLocaleString()}. <Link className="underline" href="/pricing">View plans</Link></p>}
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
                <QRCodeCanvas id="private-qr" value={generatedLink} size={400} marginSize={4} level="M" style={{width:200,height:200}} title="Private print QR code"/>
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
                  Link & QR generated
                  {expiresAt&&<span className="block text-sm font-medium">Expires {new Date(expiresAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"long"})}</span>}
                </span>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Copy the full link now. It cannot be recovered from your dashboard. Send the PIN separately. Anyone with both can open the files.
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
              <button type="button" onClick={async()=>{
                if(!navigator.share){copyToClipboard();return}
                try{await navigator.share({title:"Private print link",text:generatedLink})}
                catch(e){if(!(e instanceof DOMException && e.name==="AbortError"))setError("Use Copy to share the link.")}
              }} className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white">Share link</button>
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


                    return (
                      <div 
                        key={index}
                        className="group relative h-24 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 overflow-hidden flex flex-col justify-between p-2 text-[10px]"
                      >
                        {isImg ? (
                          <LocalPreview file={f}/>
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
                  <option value="0.0166">1 Minute</option>
                  <option value="0.0833">5 Minutes</option>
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
                  Opening limit (1–5)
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

            <p className="text-xs text-zinc-500 dark:text-zinc-400">Expiry starts when the link is created. Opening it later does not restart the timer. Each opening uses one session, even if printing is cancelled.</p>
            {/* Security configuration options (PIN & Blur Previews) */}
            <div className="border-t border-zinc-200/50 dark:border-zinc-800/50 pt-4 space-y-4">
              
              <label className="block space-y-2 text-sm font-semibold">Six-digit PIN · send separately
                <input
                  type="password"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric" required autoComplete="off" placeholder="Set a six-digit PIN"
                  className="w-full px-3 py-2 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white text-sm rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                />
              </label>

              {/* Blur Document Previews Checkbox */}
              <div className="flex items-center justify-between border-t border-zinc-200/30 pt-4">
                <div>
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 block">Blur Document Previews</span>
                  <span className="text-[10px] text-zinc-400">Blur the preview when the window loses focus</span>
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
                disabled={files.length === 0 || uploading || planUnavailable || !usage.available || files.length > maxFiles}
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
        title="Private print links"
        subtitle="Choose a trusted recipient. You control new access, but a recipient can retain a copy."
        steps={[
          { title: "Upload & Encrypt", desc: "Files are encrypted locally on your device using AES-256-GCM encryption." },
          { title: "Configure Security", desc: "Choose the number of openings, expiry and six-digit PIN." },
          { title: "Share Print Link & QR", desc: "Share the link or QR code with anyone. Send the six-digit PIN separately." }
        ]}
        features={[
          { icon: "🛡️", title: "Limited access", desc: "Choose one to five openings. Viewing ends when the link expires or the session closes." },
          { icon: "🔐", title: "AES-256 Client Encryption", desc: "Your browser encrypts the file names and keys before sending them." },
          { icon: "⌛", title: "Link expiry", desc: "Links automatically expire after a set time or after maximum openings are reached." }
        ]}
        faqs={[
          { question: "Do I need to choose a listed print shop?", answer: "No. Copy your link and send it to anyone via WhatsApp, email or another app. Send the six-digit PIN separately." },
          { question: "Can someone keep a copy?", answer: "Yes. A recipient or print system may save a copy. Choose someone you trust with the document." },
          { question: "Can I set a PIN password for my print links?", answer: "Every new website link requires a six-digit PIN. Send it separately from the link." },
          { question: "What happens after the document is printed?", answer: "Each successful opening uses one session. New access stops at the limit or expiry. Server cleanup follows separately." }
        ]}
      />

      <ToolSeoSchema
        name="Secure Document Link Generator"
        description="Use encrypted sharing, a PIN and time-limited print sessions."
        url="https://printsafely.app/upload"
        steps={[
          "Upload your PDF, DOCX, or Image files into the secure generator.",
          "Set the opening limit, expiry and PIN.",
          "Share the link or QR code with your recipient and send the PIN separately."
        ]}
        faqs={[
          { question: "Do I need to choose a listed print shop?", answer: "No. Copy your link and send it to anyone via WhatsApp, email or another app. Send the six-digit PIN separately." },
          { question: "Can someone keep a copy?", answer: "Yes. A recipient or print system may save a copy. Choose someone you trust with the document." },
          { question: "Can I set a PIN password for my print links?", answer: "Every new website link requires a six-digit PIN. Send it separately from the link." },
          { question: "What happens after the document is printed?", answer: "Each successful opening uses one session. New access stops at the limit or expiry. Server cleanup follows separately." }
        ]}
      />
    </div>
  );
}
