// Only encrypted tool output is written to IndexedDB. The key stays in the originating tab.
const handoff="safelyprint.pending";
const storeName="forwarded_files";
const lifetime=5*60*1000;
function open(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open("SafelyPrintDB",1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName)};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function access(key:string,record?:{cipher:ArrayBuffer;iv:Uint8Array;expires:number}){
  const db=await open();
  try{
    return await new Promise<{cipher:ArrayBuffer;iv:Uint8Array<ArrayBuffer>;expires:number}|undefined>((resolve,reject)=>{
      const tx=db.transaction(storeName,"readwrite");
      const store=tx.objectStore(storeName);
      store.delete("active_forward");
      const read=store.get(key);
      if(record)store.put(record,key);else store.delete(key);
      const cursor=store.openCursor();
      cursor.onsuccess=()=>{
        const entry=cursor.result;
        if(!entry)return;
        if(!(entry.value?.expires>Date.now()))entry.delete();
        entry.continue();
      };
      tx.oncomplete=()=>resolve(read.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
export async function forwardFile(blob:Blob,name:string,type:string,uid?:string){
  if(!blob.size||blob.size>10*1024*1024)throw Error("File must be at most 10 MB.");
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},true,["encrypt","decrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,await blob.arrayBuffer());
  const id=crypto.randomUUID(),expires=Date.now()+lifetime;
  await access(id,{cipher,iv,expires});
  try{
    const exported=await crypto.subtle.exportKey("jwk",key);
    discardForward();
    sessionStorage.setItem(handoff,JSON.stringify({id,expires,uid,name,type,key:exported}));
    window.dispatchEvent(new Event("safelyprint-handoff"));
  }catch(error){
    await access(id).catch(()=>{});
    throw error;
  }
}
export async function takeFile(uid:string){
  const raw=sessionStorage.getItem(handoff);
  if(!raw){await access("expired");return}
  sessionStorage.removeItem(handoff);
  const item=JSON.parse(raw);
  const data=await access(item.id);
  if(!data || item.expires<=Date.now() || data.expires<=Date.now() || (item.uid&&item.uid!==uid))return;
  const key=await crypto.subtle.importKey("jwk",item.key,"AES-GCM",false,["decrypt"]);
  const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.iv},key,data.cipher);
  return new File([bytes],item.name,{type:item.type});
}
export function discardForward(){
  const raw=sessionStorage.getItem(handoff);
  if(!raw)return;
  sessionStorage.removeItem(handoff);
  try{
    const {id}=JSON.parse(raw);
    if(typeof id==="string")void access(id).catch(()=>{});
  }catch{/* A malformed tab record has already been removed. */}
}
export function scheduleRemoval(){
  let timer:ReturnType<typeof setTimeout>|undefined;
  function arm(){
    clearTimeout(timer);
    try{
      const raw=sessionStorage.getItem(handoff);
      if(!raw)return;
      const remaining=Number(JSON.parse(raw).expires)-Date.now();
      if(!Number.isFinite(remaining)||remaining<=0){discardForward();return}
      timer=setTimeout(arm,Math.min(lifetime,remaining));
    }catch{
      try{sessionStorage.removeItem(handoff)}catch{/* Storage unavailable. */}
    }
  }
  // Sweep expired orphan records even when the originating tab has closed.
  const sweep=()=>{arm();void access("expired").catch(()=>{})};
  sweep();
  const interval=setInterval(sweep,lifetime);
  window.addEventListener("safelyprint-handoff",arm);
  window.addEventListener("pageshow",arm);
  document.addEventListener("visibilitychange",arm);
  return ()=>{
    clearTimeout(timer);
    clearInterval(interval);
    window.removeEventListener("safelyprint-handoff",arm);
    window.removeEventListener("pageshow",arm);
    document.removeEventListener("visibilitychange",arm);
  };
}
