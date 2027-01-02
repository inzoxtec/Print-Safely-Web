import type {DocumentReference,Firestore} from "firebase-admin/firestore";

// The parent remains a retry marker until every chunk has been deleted.
export async function purgeExpired(ref:DocumentReference,deadline=Infinity){
  const due=await ref.firestore.runTransaction(async tx=>{
    const row=(await tx.get(ref)).data();
    if(!row || !(row.cleanupAt<=Date.now()))return false;
    // Strip credentials first. A failed worker yields its place in the queue to older items.
    tx.set(ref,{ownerUid:row.ownerUid,status:"revoked",cleanupAt:Date.now()+60000});
    return true;
  });
  if(!due)return;
  while(Date.now()<deadline){
    const page=await ref.collection("parts").select().limit(8).get();
    if(page.empty){await ref.delete();return}
    const batch=ref.firestore.batch();
    for(const part of page.docs)batch.delete(part.ref);
    await batch.commit();
  }
  // A later sweep can resume from the first remaining part.
}

export async function sweep(db:Firestore){
  const deadline=Date.now()+20000;
  let deferred=0;
  const rows=await db.collection("privateShares").where("cleanupAt","<=",Date.now()).limit(25).select().get();
  for(let i=0;i<rows.size;i+=4){
    if(Date.now()>=deadline){deferred+=rows.size-i;break}
    const group=await Promise.allSettled(rows.docs.slice(i,i+4).map(row=>purgeExpired(row.ref,deadline)));
    if(group.some(s=>s.status==="rejected"))console.warn("Private upload cleanup needs retry.");
  }
  if(deferred || rows.size===25 || Date.now()>=deadline)
    console.warn("Share cleanup may have pending work",{selected:rows.size,deferred});
  return rows.size;
}
