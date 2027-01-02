import {getFirestore} from "firebase-admin/firestore";
import {adminApp} from "../../lib/firebase-admin.mjs";
import {sweep} from "../../lib/share-cleanup";

export default async function expireShares(){
  await sweep(getFirestore(adminApp()));
}
export const config={schedule:"*/5 * * * *"};
