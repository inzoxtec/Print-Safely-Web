// Never read, forward or execute uploaded Word documents.
export function POST(){
  return Response.json({error:"Use the local DOCX converter."},{status:410,headers:{"Cache-Control":"no-store"}});
}
