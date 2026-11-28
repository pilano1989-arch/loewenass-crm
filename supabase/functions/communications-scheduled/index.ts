import {createClient} from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import {createSmtpMailer,smtpOptions} from '../_shared/smtp-core.mjs';
import {createScheduledCommunicationsHandler} from './handler.mjs';
const env=(key:string)=>Deno.env.get(key)||'';
const service=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY')||JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}').default,{auth:{persistSession:false,autoRefreshToken:false}});
const password=env('OFFBOARDING_SMTP_PASSWORD');
const mailer=createSmtpMailer({client:service,transport:nodemailer.createTransport(smtpOptions(password)),configured:Boolean(password)});
Deno.serve(createScheduledCommunicationsHandler({client:service,mailer,region:env('SB_REGION')}));
