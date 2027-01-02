// Keep this list aligned with the literal Proxy matcher.
const accountPages=new Set(["admin","dashboard","upload","shop","login","signup","forgot-password","reset-password","rewards"]);
export function pageZone(pathname:string){
  const root=pathname.split("/")[1];
  if(root==="p")return "viewer";
  if(root==="pricing" && process.env.NEXT_PUBLIC_FIREBASE_EMULATORS==="true")return "sandbox-checkout";
  if(root==="tools")return "tools";
  return accountPages.has(root)?"account":"public";
}
