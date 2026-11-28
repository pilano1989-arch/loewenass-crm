import type { SupabaseClient } from '@supabase/supabase-js';

export type CredentialChange =
 | {kind:'email';email:string;currentPassword:string}
 | {kind:'password';password:string;confirmation:string;currentPassword:string;nonce?:string};
function fail(code:string):never {throw Object.assign(new Error(code),{code});}
export async function changeCustomerCredentials(client:SupabaseClient,userId:string,change:CredentialChange){
 if(!change.currentPassword)fail('current_password_required');
 if(change.kind==='password'){
  if(change.password.length<10)fail('password_too_short');
  if(change.password!==change.confirmation)fail('password_mismatch');
  if(change.password===change.currentPassword)fail('same_password');
 }else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(change.email.trim())||change.email.trim().length>254)fail('invalid_email');
 const current=await client.auth.getUser();
 if(current.error)throw current.error;
 if(!current.data.user?.email||current.data.user.id!==userId)fail('session_mismatch');
 const email=current.data.user.email;
 if(change.kind==='email'&&email.toLowerCase()===change.email.trim().toLowerCase())fail('same_email');
 const profile=await client.from('profiles').select('id,role,is_active').eq('id',userId).single();
 if(profile.error||profile.data?.role!=='customer'||!profile.data?.is_active)fail('customer_required');
 // Fresh password authentication precedes both actions. No metadata or profile
 // update is used to change credentials; only the current Auth identity is used.
 const verified=await client.auth.signInWithPassword({email,password:change.currentPassword});
 if(verified.error)throw verified.error;
 if(verified.data.user?.id!==userId||!verified.data.session)fail('session_mismatch');
 const result=change.kind==='email'
  ?await client.auth.updateUser({email:change.email.trim().toLowerCase()},{emailRedirectTo:'https://loewenass.pillig-koeln.de/auth/bestaetigen'})
  :await client.auth.updateUser({password:change.password,current_password:change.currentPassword,...(change.nonce?{nonce:change.nonce}: {})});
 if(result.error)throw result.error;
 if(!result.data.user||result.data.user.id!==userId)fail('missing_receipt');
 return result.data.user;
}
export function credentialError(error:unknown){
 const code=error&&typeof error==='object'&&'code'in error?String(error.code):'';
 const messages:Record<string,string>={
  current_password_required:'Bitte dein aktuelles Passwort eingeben.',invalid_credentials:'Das aktuelle Passwort wurde nicht bestätigt. Bitte prüfe deine Eingabe.',
  invalid_email:'Bitte eine gültige E-Mail-Adresse eingeben.',same_email:'Diese E-Mail-Adresse verwendest du bereits.',email_exists:'Die neue Adresse kann nicht verwendet werden. Bitte eine andere Adresse wählen oder das Backoffice kontaktieren.',user_already_exists:'Diese Adresse kann nicht verwendet werden.',
  password_too_short:'Das neue Passwort muss mindestens 10 Zeichen lang sein.',password_mismatch:'Die beiden neuen Passwörter stimmen nicht überein.',same_password:'Bitte ein anderes Passwort als bisher wählen.',weak_password:'Das Passwort erfüllt die Sicherheitsanforderungen nicht. Bitte ein längeres, einzigartiges Passwort wählen.',
  session_mismatch:'Die Sitzung hat sich geändert. Bitte neu anmelden und erneut versuchen.',session_not_found:'Bitte melde dich erneut an.',customer_required:'Die Änderung ist nur für dein aktives Kundenkonto verfügbar.',
  over_request_rate_limit:'Zu viele Versuche. Bitte warte einige Minuten und versuche es erneut.',over_email_send_rate_limit:'Zu viele E-Mail-Anfragen. Bitte warte einige Minuten und prüfe dein Postfach.',
  reauthentication_needed:'Bitte fordere den Sicherheitscode an und trage ihn unten ein.',reauthentication_not_valid:'Der Sicherheitscode ist ungültig oder abgelaufen. Bitte einen neuen Code anfordern.',
 };
 return messages[code]||'Die Änderung konnte nicht bestätigt werden. Bitte den aktuellen Status prüfen und erneut versuchen. Bei anhaltenden Problemen hilft das Backoffice.';
}
