export const siteDefaults={version:0,announcement:"",ads:false};
export type SiteControls=typeof siteDefaults;
export function validSite(input:unknown):input is SiteControls{
  const s=input as SiteControls;
  return !!s && Object.keys(s).length===3 && Number.isSafeInteger(s.version) && s.version>=0 &&
    typeof s.announcement==="string" && s.announcement.length<=160 && typeof s.ads==="boolean";
}
export const placements=["Default","Sponsored","Standard","Hidden"] as const;
export type Placement=typeof placements[number];
