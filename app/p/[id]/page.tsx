// app/p/[id]/page.tsx
"use client";

import React, { useEffect, useState, useRef, Suspense } from "react";
import { useParams } from "next/navigation";
import {PinRetryError,share} from "@/lib/share-client";
import {decryptBytes,decryptFile} from "@/lib/crypto";
import Link from "next/link";
import { useSafelyPrintExtension, EXTENSION_ID } from "@/app/hooks/useSafelyPrintExtension";
import PrintSetupModal, { PrintSettings } from "@/app/components/PrintSetupModal";

interface FileItem {
  name: string;
  type: string;

  decryptedUrl?: string;
}

function SecurePrintPageContent() {
  const params = useParams();

  const docId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState("");
  const [error, setError] = useState("");
  const [docData,setDocData]=useState({printCount:0,printLimit:1,blurEnabled:false});
  
  // Security PIN states
  const [pinRequired, setPinRequired] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [retryAt,setRetryAt]=useState(0);
  const [waitSeconds,setWaitSeconds]=useState(0);
  useEffect(()=>{
    if(!retryAt)return;
    const tick=()=>{
      const left=Math.max(0,Math.ceil((retryAt-Date.now())/1000));
      setWaitSeconds(left);
      if(!left)setRetryAt(0);
    };
    tick();
    const timer=window.setInterval(tick,250);
    return ()=>window.clearInterval(timer);
  },[retryAt]);
  
  // Render / Display states
  const [authorized, setAuthorized] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [windowActive, setWindowActive] = useState(true);
  const [decryptedFiles, setDecryptedFiles] = useState<FileItem[]>([]);
  
  // Dynamic page counts for PDF files
  const [pdfPageCounts, setPdfPageCounts] = useState<Record<number, number>>({});
  
  // Printing Single File State
  const [activePrintIndex, setActivePrintIndex] = useState<number | null>(null);

  // Status Banner Messages
  const [printStatusMessage, setPrintStatusMessage] = useState<string | null>(null);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  

  // Load PDF.js Script dynamically on mount
  useEffect(() => {
    const loadPdfJS = () => {
      if ((window as any).pdfjsLib) return;

      const script = document.createElement("script");
      script.src = "/vendor/pdfjs-3.11.174/pdf.min.js";
      script.onload = () => {
        (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = 
          "/vendor/pdfjs-3.11.174/pdf.worker.min.js";
      };
      document.body.appendChild(script);
    };
    loadPdfJS();
  }, []);

  const fragment=useRef("");
  const controller=useRef<AbortController|null>(null);
  const urls=useRef<string[]>([]);
  const deadline=useRef<ReturnType<typeof setTimeout>|null>(null);
  const session=useRef("");
  const [expiresAt,setExpiresAt]=useState<number>();
  const endsAt=useRef(0);
  const checking=useRef<Promise<boolean>|null>(null);
  const release=React.useCallback(()=>{
    controller.current?.abort();
    if(deadline.current)clearTimeout(deadline.current);
    for(const url of urls.current)URL.revokeObjectURL(url);
    urls.current=[];
    const credential=session.current;
    session.current="";
    if(credential)void share("finish",{id:docId,session:credential}).catch(()=>{});
  },[docId]);
  const destroyDocumentData=React.useCallback(()=>{
    release();
    fragment.current="";
    setPrintStatusMessage(null);setPdfPageCounts({});setExpiresAt(undefined);
    setPinInput("");setAuthorized(false);setDecryptedFiles([]);setLoading(false);
    setError("This viewing session has ended. Reopen the original link if access remains.");
  },[release]);
  useEffect(()=>{
    if(location.hash){
      fragment.current=location.hash.slice(1);
      history.replaceState(history.state,"",location.pathname);
    }
    if(!fragment.current)setError("A complete private link is required. Ask the sender for a new website link.");
    setPinRequired(true);setLoading(false);
    window.addEventListener("pagehide",destroyDocumentData);
    return ()=>{window.removeEventListener("pagehide",destroyDocumentData);release()};
  },[destroyDocumentData,release]);

  const verifyViewing=React.useCallback(()=>{
    const credential=session.current;
    if(!credential)return Promise.resolve(false);
    if(performance.now()>=endsAt.current){
      destroyDocumentData();
      return Promise.resolve(false);
    }
    if(checking.current)return checking.current;
    const started=performance.now();
    checking.current=share("check",{id:docId,session:credential},undefined,AbortSignal.timeout(10000))
      .then(result=>{
        if(session.current!==credential)return false;
        const remaining=Number(result.remainingMs);
        if(!Number.isFinite(remaining))throw Error();
        endsAt.current=Math.min(endsAt.current,started+remaining);
        const left=endsAt.current-performance.now();
        if(left<=0)throw Error();
        if(deadline.current)clearTimeout(deadline.current);
        deadline.current=setTimeout(destroyDocumentData,left);
        return true;
      }).catch(()=>{
        if(session.current===credential)destroyDocumentData();
        return false;
      }).finally(()=>{checking.current=null});
    return checking.current;
  },[docId,destroyDocumentData]);

  useEffect(()=>{
    if(!authorized)return;
    const check=()=>{if(!document.hidden)void verifyViewing()};
    const timer=setInterval(check,60000);
    document.addEventListener("visibilitychange",check);
    window.addEventListener("focus",check);
    window.addEventListener("offline",destroyDocumentData);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener("visibilitychange",check);
      window.removeEventListener("focus",check);
      window.removeEventListener("offline",destroyDocumentData);
    };
  },[authorized,verifyViewing,destroyDocumentData]);

  const handlePinSubmit=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(retryAt>Date.now() || controller.current || !/^[0-9]{6}$/.test(pinInput))return;
    const params=new URLSearchParams(fragment.current);
    const key=params.get("key"),token=params.get("access");
    if(!key||!token){setError("Incomplete link. Ask for a new one.");return}
    const abort=new AbortController();
    controller.current=abort;
    const {signal}=abort;
    setPinError("");setLoadingProgress("Verifying access…");setLoading(true);
    try{
      const started=performance.now();
      const result=await share("open",{id:docId,token,pin:pinInput},undefined,signal);
      if(signal.aborted)return;
      session.current=result.session;
      fragment.current="";
      endsAt.current=started+Number(result.remainingMs);
      const timeout=endsAt.current-performance.now();
      setExpiresAt(result.until);
      if(!Number.isFinite(timeout)||timeout<=0){destroyDocumentData();return}
      deadline.current=setTimeout(destroyDocumentData,timeout);
      const manifest=JSON.parse(new TextDecoder().decode(await decryptBytes(result.manifest,key,result.iv)));
      if(!Array.isArray(manifest)||manifest.length!==result.parts.length||manifest.length>20)throw Error();
      const files:FileItem[]=[];
      for(let index=0;index<manifest.length;index++){
        const file=manifest[index];
        if(typeof file.name!=="string"||file.name.length>512||file.totalChunks!==result.parts[index]||
          !["application/pdf","image/png","image/jpeg","image/gif","image/webp","application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(file.type))throw Error();
        setLoadingProgress("Decrypting "+(index+1)+" of "+manifest.length+"…");
        const chunks:string[]=[];
        for(let part=0;part<file.totalChunks;part++){
          const block=await share("read",{id:docId,session:result.session,index,part},undefined,signal);
          chunks.push(block.data);
        }
        const decryptedUrl=await decryptFile(chunks.join(""),file.keyString,file.ivString,file.type);
        if(signal.aborted){URL.revokeObjectURL(decryptedUrl);return}
        urls.current.push(decryptedUrl);
        files.push({name:file.name,type:file.type,decryptedUrl});
      }
      if(signal.aborted)return;
      if(!await verifyViewing())return;
      setDocData({printCount:result.printCount,printLimit:result.printLimit,blurEnabled:result.blurEnabled});
      setDecryptedFiles(files);setPinRequired(false);setAuthorized(true);
      setPrintStatusMessage("Opening "+result.printCount+" of "+result.printLimit+" used. Printing or ending the session closes this viewer.");
      setShowTermsModal(true);
    }catch(error){
      if(signal.aborted)return;
      if(session.current){release();setError("Unable to open the encrypted files. Ask the sender for a fresh link.")}
      else if(error instanceof PinRetryError){
        setPinError(error.message);
        setRetryAt(Date.now()+error.seconds*1000);
        setWaitSeconds(error.seconds);
      }
      else setPinError(error instanceof Error?error.message:"Unable to verify access.");
      controller.current=null;
    }finally{
      setPinInput("");setLoading(false);
    }
  };

  // 5. Render Decrypted Files to Canvases
  useEffect(() => {
    if (decryptedFiles.length === 0) return;

    let disposed=false;
    let cancelRender:(()=>void)|undefined;
    const renderAllDocuments = async () => {
      let lastEnteredPassword = "";

      for (let index = 0; index < decryptedFiles.length; index++) {
        if(disposed)return;
        const file = decryptedFiles[index];
        if (!file.decryptedUrl) continue;

        // --- CASE A: PDF FILE RENDERING ---
        if (file.type === "application/pdf") {
          try {
            const pdfjsLib = (window as any).pdfjsLib;
            if (!pdfjsLib) {
              await new Promise((resolve) => setTimeout(resolve, 500));
            }
            if(disposed)return;
            const activePdfJs = (window as any).pdfjsLib || pdfjsLib;

            const loadingTask = activePdfJs.getDocument({
              url: file.decryptedUrl,
              isEvalSupported: false,
              password: lastEnteredPassword || undefined
            });
            cancelRender=()=>{void loadingTask.destroy().catch(()=>{})};
            loadingTask.onPassword = (updatePassword: any, reason: number) => {
              if(disposed)return;
              const enteredPassword = prompt(
                reason === 1
                  ? `"${file.name}" is password-protected. Please enter the password to view:`
                  : `Incorrect password for "${file.name}". Please enter the correct password:`
              );
              if (enteredPassword !== null) {
                lastEnteredPassword = enteredPassword;
                updatePassword(enteredPassword);
              } else {
                cancelRender?.();
                cancelRender=undefined;
              }
            };
            const pdf = await loadingTask.promise;
            if(disposed)return;

            setPdfPageCounts((prev) => ({ ...prev, [index]: pdf.numPages }));

            // 1. Render Secure Page 1 Thumbnail Canvas
            const page1 = await pdf.getPage(1);
            if(disposed)return;
            const thumbCanvas = document.getElementById(`thumb-canvas-${index}`) as HTMLCanvasElement;
            if (thumbCanvas) {
              const thumbCtx = thumbCanvas.getContext("2d");
              if (thumbCtx) {
                const scale = 120 / page1.getViewport({ scale: 1 }).width;
                const viewport = page1.getViewport({ scale: scale });
                thumbCanvas.width = viewport.width;
                thumbCanvas.height = viewport.height;
                await page1.render({ canvasContext: thumbCtx, viewport: viewport }).promise;
              }
            }

            // 2. Render each print page canvas
            for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
              const page = await pdf.getPage(pageNum);
              if(disposed)return;
              const canvasId = `canvas-${index}-${pageNum - 1}`;
              
              let canvas = document.getElementById(canvasId) as HTMLCanvasElement;
              while (!canvas && !disposed) {
                await new Promise((resolve) => setTimeout(resolve, 50));
                canvas = document.getElementById(canvasId) as HTMLCanvasElement;
              }

              if(disposed)return;
              const ctx = canvas.getContext("2d");
              if (!ctx) continue;

              const viewport = page.getViewport({ scale: 1.8 });
              canvas.width = viewport.width;
              canvas.height = viewport.height;

              await page.render({ canvasContext: ctx, viewport: viewport }).promise;
            }
          } catch {
            if(!disposed)setPrintStatusMessage("A PDF could not be displayed.");
          } finally {
            cancelRender?.();
            cancelRender=undefined;
          }
        } 
        // --- CASE B: IMAGE FILE RENDERING ---
        else if (file.type.startsWith("image/")) {
          const canvas = document.getElementById(`canvas-${index}-0`) as HTMLCanvasElement;
          const thumbCanvas = document.getElementById(`thumb-canvas-${index}`) as HTMLCanvasElement;

          const img = new Image();
          await new Promise<void>((resolve) => {
            cancelRender=()=>{
              img.onload=null;
              img.onerror=null;
              img.removeAttribute("src");
              resolve();
            };
            img.onerror=()=>resolve();
            img.onload = () => {
              if(disposed){resolve();return}
              if (canvas) {
                canvas.width = img.width;
                canvas.height = img.height;
                canvas.getContext("2d")?.drawImage(img, 0, 0);
              }
              if (thumbCanvas) {
                const thumbCtx = thumbCanvas.getContext("2d");
                if (thumbCtx) {
                  const scale = 120 / img.width;
                  thumbCanvas.width = 120;
                  thumbCanvas.height = img.height * scale;
                  thumbCtx.drawImage(img, 0, 0, 120, img.height * scale);
                }
              }
              resolve();
            };
            img.src=file.decryptedUrl!;
          });
          cancelRender=undefined;
        }
      }
    };

    void renderAllDocuments();
    return ()=>{disposed=true;cancelRender?.()};
  }, [decryptedFiles]);

  // 6. Window Blur Protection (Tab focus shield)
  useEffect(() => {
    if (!authorized) return;

    const handleBlur = () => {
      setWindowActive(false);
    };

    const handleFocus = () => {
      setWindowActive(true);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") e.preventDefault();
      if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "I")) e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && e.key === "c") e.preventDefault();
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    const visibility=()=>document.hidden?handleBlur():handleFocus();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("contextmenu", handleContextMenu);

    return () => {
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("contextmenu", handleContextMenu);
    };
  }, [authorized]);

  // Modal & Print Customization states
  const [isPrintSetupOpen, setIsPrintSetupOpen] = useState(false);
  const [pendingSingleIndex, setPendingSingleIndex] = useState<number | null>(null);

  const triggerPrintModal = async (singleIndex: number | null = null) => {
    if(!await verifyViewing())return;
    if (!extensionInstalled) {
      // Direct browser print without showing modal when extension is not installed
      if (singleIndex !== null) {
        handlePrintSingle(singleIndex);
      } else {
        handlePrint();
      }
      return;
    }

    setPendingSingleIndex(singleIndex);
    setIsPrintSetupOpen(true);
  };

  const executePrintWithSettings = async (settings: PrintSettings) => {
    setIsPrintSetupOpen(false);
    if(!await verifyViewing())return;

    // 1. Inject dynamic CSS print settings rule into document
    const oldStyle = document.getElementById("safelyprint-dynamic-page-style");
    if (oldStyle) oldStyle.remove();

    const styleEl = document.createElement("style");
    styleEl.id = "safelyprint-dynamic-page-style";

    let sizeCss = "auto";
    if (settings.paperSize === "a4") {
      sizeCss = settings.orientation === "landscape" ? "A4 landscape" : "A4 portrait";
    } else if (settings.paperSize === "letter") {
      sizeCss = settings.orientation === "landscape" ? "letter landscape" : "letter portrait";
    } else if (settings.paperSize === "legal") {
      sizeCss = settings.orientation === "landscape" ? "legal landscape" : "legal portrait";
    } else if (settings.paperSize === "idcard") {
      sizeCss = "85.6mm 53.98mm landscape";
    } else if (settings.orientation === "landscape") {
      sizeCss = "landscape";
    } else if (settings.orientation === "portrait") {
      sizeCss = "portrait";
    }

    const marginCss = settings.margin === "none" ? "0mm" : settings.margin === "minimal" ? "5mm" : "auto";

    styleEl.innerHTML = `
      @media print {
        @page {
          size: ${sizeCss} !important;
          margin: ${marginCss} !important;
        }
      }
    `;
    document.head.appendChild(styleEl);

    // 2. Extension Direct Printing Pipeline
    if (extensionInstalled && settings.selectedFileIndices.length > 0) {
      setPrinting(true);
      setPrintStatusMessage("Sending document(s) to physical printer via SafelyPrint Extension...");

      let sentCount = 0;
      for (const fileIdx of settings.selectedFileIndices) {
        const file = decryptedFiles[fileIdx];
        if (file && file.decryptedUrl) {
          try {
            const base64 = await blobUrlToBase64(file.decryptedUrl);
            const ext = file.name.split(".").pop()?.toLowerCase() || "pdf";
            if(!await verifyViewing()){setPrinting(false);return}
            await printBase64(base64, ext, {
              printerName: settings.targetPrinter,
              paperSize: settings.paperSize,
              orientation: settings.orientation,
              margin: settings.margin,
            });
            sentCount++;
          } catch (err) {
            console.error("Extension print error:", err);
          }
        }
      }

      setPrinting(false);

      if (sentCount > 0) {
        setPrintStatusMessage(
          sentCount === 1
            ? `File printed successfully via Extension.`
            : `${sentCount} documents printed successfully via Extension.`
        );

        destroyDocumentData();
      } else {
        setPrintStatusMessage("Failed to print: Extension transmission error.");
      }
      return;
    }

    // 3. Standard Fallback Web Printing
    if (pendingSingleIndex !== null) {
      await handlePrintSingle(pendingSingleIndex);
    } else {
      await handlePrint();
    }
  };

  // Chrome Extension Integration
  const { extensionInstalled, printers, refreshPrinters, printBase64, status: extStatus } = useSafelyPrintExtension();

  // Helper to convert blob URL to Base64
  const blobUrlToBase64 = async (blobUrl: string): Promise<string> => {
    const response = await fetch(blobUrl);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        resolve(res.includes(",") ? res.split(",")[1] : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  // 7. Print Trigger Action: Print Entire Package
  const handlePrint = async () => {
    setPrinting(true);

    if (extensionInstalled && decryptedFiles.length > 0) {
      try {
        setPrintStatusMessage("Sending package to physical printer via SafelyPrint Extension...");
        for (let i = 0; i < decryptedFiles.length; i++) {
          const file = decryptedFiles[i];
          if (file.decryptedUrl) {
            const base64 = await blobUrlToBase64(file.decryptedUrl);
            const ext = file.name.split(".").pop()?.toLowerCase() || "pdf";
            if(!await verifyViewing()){setPrinting(false);return}
            await printBase64(base64, ext);
          }
        }
        setPrinting(false);
        setPrintStatusMessage("Entire package printed successfully via Extension.");

        destroyDocumentData();
        return;
      } catch (err) {
        console.error("Extension print error:", err);
      }
    }

    // Standard Fallback Printing
    const afterPrint = async () => {
      window.removeEventListener("afterprint", afterPrint);
      setPrinting(false);
      // Browsers also fire afterprint when the print dialog is cancelled.

      destroyDocumentData();
    };

    if(!session.current||!controller.current)return;
    if(performance.now()>=endsAt.current){destroyDocumentData();return}
    window.addEventListener("afterprint",afterPrint,{once:true,signal:controller.current.signal});
    try{window.print()}catch{destroyDocumentData()}
  };

  // 8. Print Trigger Action: Print Single Document
  const handlePrintSingle = async (index: number) => {
    setActivePrintIndex(index);
    setPrinting(true);

    if (extensionInstalled && decryptedFiles[index]?.decryptedUrl) {
      try {
        const file = decryptedFiles[index];
        setPrintStatusMessage(`Sending "${file.name}" to printer via SafelyPrint Extension...`);
        const base64 = await blobUrlToBase64(file.decryptedUrl!);
        const ext = file.name.split(".").pop()?.toLowerCase() || "pdf";
        if(!await verifyViewing()){setPrinting(false);return}
        const success = await printBase64(base64, ext);

        setActivePrintIndex(null);
        setPrinting(false);

        if (success) {
          setPrintStatusMessage(`File "${file.name}" printed successfully via Extension.`);
          destroyDocumentData();
        } else {
          setPrintStatusMessage(`Failed to print "${file.name}": Extension error.`);
        }
        return;
      } catch (err) {
        console.error("Single extension print error:", err);
      }
    }

    // Standard Fallback Printing
    const afterPrintSingle = async () => {
      window.removeEventListener("afterprint", afterPrintSingle);
      setActivePrintIndex(null);
      setPrinting(false);
      // Closing the dialog ends the session even if the job was cancelled.

      destroyDocumentData();
    };

    if(!session.current||!controller.current)return;
    const signal=controller.current.signal;
    window.addEventListener("afterprint",afterPrintSingle,{once:true,signal});
    setTimeout(() => {
      if(signal.aborted || !session.current)return;
      if(performance.now()>=endsAt.current){destroyDocumentData();return}
      try{window.print()}catch{destroyDocumentData()}
    }, 80);
  };
  const handleTermsAccept = () => {

    setShowTermsModal(false);
  };
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-10 w-10 text-blue-500" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="text-sm font-semibold text-zinc-400">
            {loadingProgress || "Authorizing access..."}
          </span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 px-4">
        <div className="max-w-md w-full text-center space-y-4 p-8 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-xl">
          <div className="text-red-500 flex justify-center">
            <svg className="h-16 w-16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77-1.333.192-3 1.732-3z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-white">Document Locked</h2>
          <p className="text-sm text-zinc-400">{error}</p>
        </div>
      </div>
    );
  }

  if (pinRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 px-4">
        <div className="max-w-sm w-full bg-zinc-900 border border-zinc-800 p-8 rounded-2xl shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <div className="flex justify-center text-blue-500">
              <svg className="h-12 w-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-white">Enter Document PIN</h2>
            <p className="text-xs text-zinc-400 font-medium">Use the six-digit PIN from the sender. Opening uses one session. Five incorrect attempts lock this link.</p>
          </div>

          {pinError && (
            <div role="alert" className="p-3 text-xs bg-red-955/20 border border-red-800 text-red-400 rounded-lg text-center">
              {pinError}
            </div>
          )}

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <input
              type="password"
              required inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••••"
              className="w-full text-center text-xl tracking-widest py-3 border border-zinc-800 bg-zinc-950 text-white rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
            />
            <button
              type="submit" disabled={waitSeconds>0}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {waitSeconds>0 ? "Try again in "+waitSeconds+"s" : "Access Documents"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen w-full flex flex-col bg-zinc-950 transition-colors duration-300 print:bg-white text-white ${
      activePrintIndex !== null ? "print-single-active" : ""
    }`}>
        {/* NEW: Security & Terms Compliance Modal */}
      {showTermsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm px-4 print:hidden">
          <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 p-6 rounded-2xl shadow-2xl space-y-6 text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="flex justify-center text-amber-500">
              <svg className="h-14 w-14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77-1.333.192-3 1.732-3z" />
              </svg>
            </div>
            
            <div className="space-y-2">
              <h3 className="text-xl font-black text-white">Security & Compliance Agreement</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                This document package is protected by <span className="text-blue-500 font-bold">SafelyPrint</span>. 
                Only print with permission. Do not save or photograph the files. The browser cannot prevent copies.
              </p>
            </div>
            <div className="bg-zinc-950/40 p-4 rounded-xl border border-zinc-800/60 text-left space-y-3">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-blue-600 focus:ring-blue-500/20 cursor-pointer"
                />
                <span className="text-xs text-zinc-300 font-medium leading-relaxed">
                  I agree to print these documents directly to a physical paper printer and will not save them to this computer.
                </span>
              </label>
            </div>
            <button
              onClick={handleTermsAccept}
              disabled={!termsAccepted}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:hover:bg-blue-600 text-white font-bold rounded-xl transition shadow-lg shadow-blue-500/10 cursor-pointer disabled:cursor-not-allowed"
            >
              Proceed to Print
            </button>
          </div>
        </div>
      )}
      {/* Control Header */}
      <header className="w-full border-b border-zinc-800 bg-zinc-900/85 backdrop-blur-md px-6 py-4 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          <Link href="/" className="flex items-center">
            <img
                src="/logo-dark.svg"
                alt="SafelyPrint Logo"
                className="h-7 w-auto block dark:hidden"
            />
            <img
                src="/logo-light.svg" 
                alt="SafelyPrint Logo"
                className="h-7 w-auto hidden dark:block"
            />
        </Link>
        </div>
        
        <div className="flex gap-2">
          <button
            onClick={() => triggerPrintModal(null)}
            disabled={printing}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            {extensionInstalled ? "⚡ Silent Hardware Print (Extension Active)" : "Print Entire Package"}
          </button>

          <button
            onClick={() => destroyDocumentData()}
            className="flex items-center gap-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-550/25 px-4 py-2 rounded-xl text-xs font-semibold active:scale-95 transition-all cursor-pointer"
          >
            🔒 End session
          </button>
        </div>
      </header>

      {/* Main Body Container */}
      <div className="flex-1 flex w-full max-w-[100vw] justify-center overflow-hidden print:p-0">
        
        <main className="flex-1 p-6 print:p-0 overflow-auto bg-zinc-950 flex flex-col items-center gap-5 justify-start">
          
          {/* SCREEN GRID/LIST VIEW (Hidden during print) */}
          <div className="max-w-4xl w-full space-y-4 print:hidden">
            
            {/* Extension Connection & Marketing Security Banner */}
            {extensionInstalled ? (
              <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-800/40 text-xs flex items-center justify-between shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center text-xl font-bold">
                    ⚡
                  </div>
                  <div>
                    <span className="font-bold text-white text-sm block">SafelyPrint Chrome Extension Connected</span>
                    <span className="text-emerald-400/90 text-[11px]">
                      Direct printing is available. The printer and its computer can retain copies.
                    </span>
                  </div>
                </div>
                <span className="px-3 py-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl font-bold text-[10px]">
                  🛡️ Extension connected
                </span>
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-gradient-to-r from-blue-950/40 via-zinc-900 to-zinc-900 border border-blue-800/40 text-xs shadow-xl space-y-3.5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="h-10 w-10 rounded-2xl bg-blue-600/15 border border-blue-500/30 text-blue-400 flex items-center justify-center text-xl font-bold flex-shrink-0 mt-0.5">
                      🛡️
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-sm">Print with the optional extension</span>
                        <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[9px] font-black uppercase px-2 py-0.5 rounded-md">
                          Recommended for Print Shops
                        </span>
                      </div>
                      <p className="text-zinc-300 text-xs leading-relaxed max-w-2xl">
                        Use a trusted print shop. The optional SafelyPrint extension sends files to the local print helper.
                      </p>
                    </div>
                  </div>

                  <a
                    href={`https://chromewebstore.google.com/detail/safelyprint/${EXTENSION_ID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-shrink-0 flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold px-4 py-2.5 rounded-xl shadow-lg shadow-blue-600/20 active:scale-95 transition-all text-xs cursor-pointer border border-blue-400/30"
                  >
                    <span>🔌 Install Chrome Extension</span>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </a>
                </div>

                {/* Security Benefits */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-zinc-800/80 text-[10px] text-zinc-400 font-medium">
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-400">✓</span>
                    <span>Direct Hardware Spooling</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-400">✓</span>
                    <span>Printer selection</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-400">✓</span>
                    <span>Direct print option</span>
                  </div>
                </div>
              </div>
            )}

            {/* Permanent Print Attempt Tracker Card */}
            {docData && (
              <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-2xl flex items-center justify-between text-xs shadow-md">
                <div className="space-y-0.5">
                  <span className="text-[9px] uppercase font-extrabold text-amber-500 tracking-wider block">
                    Secure Attempt Tracker
                  </span>
                  <p className="text-zinc-300 font-medium">
                    Current opening <span className="text-white font-bold">{docData.printCount}</span> of <span className="text-white font-bold">{docData.printLimit}</span>.
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    {expiresAt&&<>Expires {new Date(expiresAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"long"})}</>}
                  </p>
                </div>
                <div className="text-right bg-zinc-950/50 px-3.5 py-2 rounded-xl border border-zinc-800/40">
                  <span className="text-zinc-500 font-bold block text-[9px] uppercase tracking-wider">
                    Remaining
                  </span>
                  <span className="text-xl font-black text-amber-500">
                    {docData.printLimit - docData.printCount}
                  </span>
                </div>
              </div>
            )}

            {/* Inline Print Notification Banner */}
            {printStatusMessage && (
              <div className="bg-blue-500/10 border border-blue-500/20 text-blue-400 p-3.5 rounded-2xl text-xs flex justify-between items-start gap-2 animate-in fade-in slide-in-from-top-2">
                <span>{printStatusMessage}</span>
                <button 
                  onClick={() => setPrintStatusMessage(null)}
                  className="text-zinc-500 hover:text-white font-bold text-xs"
                >
                  &times;
                </button>
              </div>
            )}

            {/* Document listings grid (2 files per row on desktop) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {decryptedFiles.map((file, index) => {
                const isPdf = file.type === "application/pdf";
                const totalPages = pdfPageCounts[index] || 1;
                const shouldBlur = docData.blurEnabled && !windowActive;

                return (
                  <div 
                    key={index}
                    className="flex items-center justify-between p-4 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-sm hover:shadow-md transition-shadow text-white"
                  >
                    <div className="flex items-center gap-3.5 overflow-hidden">
                      
                      {/* SECURE THUMBNAIL CANVASES */}
                      <div className={`relative w-14 h-14 rounded-xl border border-zinc-800 bg-zinc-950 flex-shrink-0 overflow-hidden ${
                        shouldBlur ? "screen-blur" : ""
                      }`}>
                        <canvas
                          id={`thumb-canvas-${index}`}
                          className="w-full h-full object-cover"
                        />
                        {isPdf && (
                          <span className="absolute bottom-1 right-1 bg-red-600 text-white font-black text-[7px] px-1 rounded uppercase tracking-wider select-none">
                            PDF
                          </span>
                        )}
                      </div>
                      
                      {/* File Info */}
                      <div className="space-y-0.5 overflow-hidden">
                        <p className="text-sm font-bold text-white truncate pr-1 max-w-[200px]">{file.name}</p>
                        <p className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">
                          {file.type.split("/")[1]} • {isPdf ? `${totalPages} pages` : "1 page"}
                        </p>
                      </div>
                    </div>

                    {/* Print Individual Document Button */}
                    <button
                      onClick={() => triggerPrintModal(index)}
                      disabled={printing}
                      className="bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-white px-3.5 py-2 rounded-sm text-xs font-bold transition cursor-pointer pointer-events-auto border border-zinc-700"
                    >
                      Print File
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* HIDDEN PRINT-ONLY CONTAINER (Invisible on screen, renders full-size canvases on print) */}
          <div className="print-only-container">
            {decryptedFiles.map((file, index) => {
              const isPdf = file.type === "application/pdf";
              const totalPages = pdfPageCounts[index] || 1;

              return (
                <div 
                  key={index} 
                  className={`print-page-wrapper doc-card-wrapper ${
                    activePrintIndex === index ? "doc-card-wrapper-active" : ""
                  }`}
                >
                  {isPdf ? (
                    Array.from({ length: totalPages }).map((_, pageIdx) => (
                      <canvas 
                        key={pageIdx}
                        id={`canvas-${index}-${pageIdx}`} 
                        className="print-canvas"
                      />
                    ))
                  ) : (
                    <canvas 
                      id={`canvas-${index}-0`} 
                      className="print-canvas"
                    />
                  )}
                </div>
              );
            })}
          </div>

        </main>

      </div>

      {/* Global CSS Stylesheet */}
      <style jsx global>{`
        /* Screen Blur Styles for thumbnails when tab is out of focus */
        .screen-blur canvas {
          filter: blur(8px) !important;
          pointer-events: none !important;
          user-select: none !important;
        }
        
        /* Hide full-scale print canvases on screen view */
        .print-only-container {
          display: none !important;
        }

        @media print {
          /* Remove Web UI headers, sidebars, buttons, and screen wrappers */
          header, aside, button, .print-hidden {
            display: none !important;
          }
          
          /* Single Document Printing Mode Override (CSS-only filtering, keeps canvases mounted) */
          .print-single-active .doc-card-wrapper {
            display: none !important;
          }
          .print-single-active .doc-card-wrapper-active {
            display: block !important;
            visibility: visible !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100vw !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
          }
          
          /* Clean print layout container sizes */
          body, html, main {
            background: white !important;
            color: black !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          
          /* Reveal target print content area and remove monitor shield constraints */
          .print-only-container, 
          .print-only-container * , 
          .print-page-wrapper, 
          .print-page-wrapper * {
            display: block !important;
            visibility: visible !important;
          }
          
          .print-only-container {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: white !important;
          }
          
          .print-page-wrapper {
            background: white !important;
            page-break-after: always;
          }
          
          /* High-res Canvas Print scaling (prevents cutting and matches paper width) */
          canvas.print-canvas {
            width: 100vw !important;
            height: auto !important;
            max-height: none !important;
            display: block !important;
            margin: 0 auto !important;
            page-break-inside: avoid;
            page-break-after: always;
          }
          
          @page {
            size: auto;
            margin: 0mm;
          }
        }
      `}</style>
      <PrintSetupModal
        isOpen={isPrintSetupOpen}
        onClose={() => setIsPrintSetupOpen(false)}
        onConfirmPrint={executePrintWithSettings}
        files={decryptedFiles}
        extensionInstalled={extensionInstalled}
        singleFileIndex={pendingSingleIndex}
        printers={printers}
        refreshPrinters={refreshPrinters}
      />
    </div>
  );
}

export default function SecurePrintPage() {
  const route=useParams();
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="animate-spin h-8 w-8 text-blue-500" />
      </div>
    }>
      <SecurePrintPageContent key={String(route.id)} />
    </Suspense>
  );
}