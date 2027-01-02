import {connection} from "next/server";
import type {ReactNode} from "react";

// A reusable static response cannot carry a fresh script nonce.
export default async function PrivateLayout({children}:{children:ReactNode}){
  await connection();
  return <>{children}</>;
}
