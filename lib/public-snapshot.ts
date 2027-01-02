// One fixed slot per public resource in each warm process. Never cache account or share data.
export function publicSnapshot<T>(load:()=>Promise<T>){
  let cached:Promise<T>|undefined;
  let expires=0;
  return ()=>{
    if(process.env.NODE_ENV!=="production")return load();
    if(!cached || Date.now()>=expires){
      expires=Date.now()+15000;
      const pending=load();
      cached=pending;
      pending.catch(()=>{if(cached===pending)cached=undefined});
    }
    return cached;
  };
}
