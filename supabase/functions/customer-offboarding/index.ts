import {createClient} from '@supabase/supabase-js';
import {createHandler} from './handler.mjs';
import {checkCrmSession} from './crm-session.mjs';
import nodemailer from 'nodemailer';
import {createSmtpMailer,smtpOptions} from './smtp.mjs';
// Supabase injects these secrets server-side. They are never exposed by the API.
const env = (key: string) => Deno.env.get(key) || '';
const secret=env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
const client=createClient(env('SUPABASE_URL'),secret,{auth:{persistSession:false,autoRefreshToken:false}});
// verify_jwt=false is required for the separate download/cron credentials.
// Every staff route independently validates getUser() + the current active role.
const password=env('OFFBOARDING_SMTP_PASSWORD');
const mailer=createSmtpMailer({client,transport:nodemailer.createTransport(smtpOptions(password)),configured:Boolean(password)});
Deno.serve(createHandler({client,secret,region:env('SB_REGION'),mailer,checkSession:token=>checkCrmSession({url:env('SUPABASE_URL'),publicKey:env('SUPABASE_ANON_KEY')||JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}').default,token})}));
