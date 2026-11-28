const TARGET='https://loewen-assurance-crm-vorschau.xandi8911.chatgpt.site/api/crm-pin';
export async function proxyCrmPin(request,fetcher=fetch){
 if(new URL(request.url).pathname!=='/api/crm/pin')return null;
 const json=(body,status)=>Response.json(body,{status,headers:{'cache-control':'no-store, private'}});
 if(request.method!=='POST')return json({ok:false,reason:'method'},405);
 const origin=request.headers.get('origin');if(!origin||origin!==new URL(request.url).origin)return json({ok:false,reason:'forbidden'},403);
 const authorization=request.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9._~-]{20,6000}$/.test(authorization))return json({ok:false,reason:'unauthorized'},401);
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({ok:false,reason:'content_type'},415);
 const reader=request.body?.getReader();if(!reader)return json({ok:false,reason:'input'},400);
 let body='',total=0;const decoder=new TextDecoder();
 for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>4096){await reader.cancel();return json({ok:false,reason:'input'},413);}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();
 try{const parsed=JSON.parse(body);if(typeof parsed.pin!=='string'||!/^\d{4}$/.test(parsed.pin))return json({ok:false,reason:'invalid_pin'},400);
  const result=await fetcher(TARGET,{method:'POST',headers:{'content-type':'application/json',origin:'https://pillig-koeln.de',authorization},body:JSON.stringify({pin:parsed.pin}),signal:AbortSignal.timeout(25000)});
  const data=await result.json();return json({ok:result.ok&&data.ok===true,...(typeof data.reason==='string'?{reason:data.reason}:{})},result.status);
 }catch{return json({ok:false,reason:'unavailable'},503);}
}
