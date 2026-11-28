import {createClient} from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import {createSmtpMailer,smtpOptions} from '../_shared/smtp-core.mjs';
import {createAvdHandler} from './handler.mjs';
const env=(key:string)=>Deno.env.get(key)||'';
const secret=env('SUPABASE_SERVICE_ROLE_KEY')||JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}').default;
const client=createClient(env('SUPABASE_URL'),secret,{auth:{persistSession:false,autoRefreshToken:false}});
const password=env('OFFBOARDING_SMTP_PASSWORD');
const mailer=createSmtpMailer({client,transport:nodemailer.createTransport(smtpOptions(password)),configured:Boolean(password)});
// Own getUser() + active customer check on every request; no anonymous send route.
Deno.serve(createAvdHandler({client,mailer,region:env('SB_REGION')}));
