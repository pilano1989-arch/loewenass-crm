import {createClient} from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import {createSmtpMailer,smtpOptions} from '../customer-offboarding/smtp.mjs';
import {adminApi} from './admin-api.ts';
const env=(name:string)=>Deno.env.get(name)||'';
const secret=env('SUPABASE_SERVICE_ROLE_KEY')||JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}').default;
const client=createClient(env('SUPABASE_URL'),secret,{auth:{persistSession:false,autoRefreshToken:false}});
const password=env('OFFBOARDING_SMTP_PASSWORD');
const mailer=createSmtpMailer({client,transport:nodemailer.createTransport(smtpOptions(password)),configured:Boolean(password)});
Deno.serve(async request=>{
 const json=(error:string,status:number)=>Response.json({error},{status,headers:{'cache-control':'no-store'}});
 if(env('SB_REGION')!=='eu-central-1')return json('Benutzerverwaltung momentan nicht in Frankfurt verfügbar.',503);
 const origin=request.headers.get('origin');
 if(origin&&!['https://pillig-koeln.de','https://www.pillig-koeln.de','https://loewenass-kundenportal.xandi8911.chatgpt.site'].includes(origin))return json('Zugriff verweigert.',403);
 if(request.method!=='POST')return json('Methode nicht erlaubt.',405);
 const action=new URL(request.url).pathname.split('/').pop();
 if(!['invite','status','send-access-link','delete-staff','update-staff'].includes(action||''))return json('Unbekannte Benutzeraktion.',404);
 const raw=await request.text();if(raw.length>16384)return json('Anfrage zu groß.',413);
 const inner=new Request('https://pillig-koeln.de/api/admin/users/'+action,{method:'POST',headers:request.headers,body:raw});
 try{return await adminApi(inner,{SUPABASE_URL:env('SUPABASE_URL'),SUPABASE_SECRET_KEY:secret,SUPABASE_PUBLISHABLE_KEY:env('SUPABASE_ANON_KEY')||JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}').default},new URL(inner.url),mailer)||json('Unbekannte Benutzeraktion.',404);}catch{return json('Der Vorgang konnte nicht abgeschlossen werden. Bitte den Status prüfen.',503);}
});
