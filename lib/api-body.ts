// Enforce actual bytes even on streamed requests with no Content-Length.
export async function readAction(request:Request, limit:number, actions:readonly string[], defaultAction?:string){
  const reject=(status:number,error:string)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
    return reject(415,"Send a JSON request.");
  if(Number(request.headers.get("content-length"))>limit)return reject(413,"Request too large.");
  const reader=request.body?.getReader();
  if(!reader)return reject(400,"Missing request.");
  try {
    let bytes=0;
    const chunks:Uint8Array[]=[];
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>limit){
        void reader.cancel().catch(()=>{});
        return reject(413,"Request too large.");
      }
      if(value.byteLength)chunks.push(value);
    }
    const body=JSON.parse(Buffer.concat(chunks,bytes).toString("utf8"));
    if(defaultAction && body && typeof body==="object" && !Array.isArray(body) && body.action===undefined)body.action=defaultAction;
    if(!body || !actions.includes(body.action))return reject(400,"Invalid request.");
    return {body,bytes};
  } catch {
    return reject(400,"Invalid request.");
  } finally {
    reader.releaseLock();
  }
}
