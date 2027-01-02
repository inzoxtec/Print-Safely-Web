import {checkout} from "@/lib/sandbox-checkout";

export const runtime="nodejs";
export async function POST(request:Request){
  return checkout(request, "verify");
}
