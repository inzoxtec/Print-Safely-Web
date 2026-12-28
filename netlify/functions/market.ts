import { marketFor, type RegionContext } from "../../lib/regional-pricing";

// Netlify provides the request context. Ignore URL parameters, body and user headers.
export default function market(request: Request, context: RegionContext) {
  if (request.method !== "GET") return new Response(null,{status:405,headers:{Allow:"GET"}});
  return Response.json(marketFor(context),{headers:{
    "Cache-Control":"private, no-store",
    "Netlify-CDN-Cache-Control":"no-store"
  }});
}
