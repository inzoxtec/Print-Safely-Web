// Authentication links may only resume a local website route.
export function loginDestination(value:string,fallback:string){
  if(!value.startsWith("/")||value.startsWith("//")||/[\\\x00-\x1f\x7f]/.test(value))return fallback;
  try{
    const base="https://safelyprint.com";
    const url=new URL(value,base);
    if(url.origin!==base||url.pathname.startsWith("//")||url.pathname.startsWith("/api/"))return fallback;
    return url.pathname+url.search+url.hash;
  }catch{return fallback}
}
