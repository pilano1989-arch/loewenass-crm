"use client";
import {type FormEvent,useCallback,useEffect,useRef,useState} from 'react';
import type {User} from '@supabase/supabase-js';
import {KeyRound,Mail,LoaderCircle} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '@/components/ui/card';
import type {AppProfile} from './auth-gate';
import {getSupabaseClient} from './supabase';
import {changeCustomerCredentials,credentialError} from './account-credentials';

export function CustomerAccountSettings({profile}:{profile:AppProfile}){
 const [user,setUser]=useState<User|null>(null),[mode,setMode]=useState<'email'|'password'|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [email,setEmail]=useState(''),[current,setCurrent]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const [needsCode,setNeedsCode]=useState(false),[nonce,setNonce]=useState('');
 const lock=useRef(false);
 const refresh=useCallback(async()=>{
  setLoading(true);
  try{const client=await getSupabaseClient();const result=await client.auth.getUser();if(result.error)throw result.error;if(result.data.user?.id!==profile.id)throw {code:'session_mismatch'};setUser(result.data.user);
   if(result.data.user.email!==profile.email)await client.auth.refreshSession();
  }catch(e){setError(credentialError(e));}finally{setLoading(false);}
 },[profile.id,profile.email]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{let stop:(()=>void)|undefined;let active=true;void getSupabaseClient().then(client=>{if(!active)return;stop=client.auth.onAuthStateChange((_event,session)=>{if(session?.user.id===profile.id)setUser(session.user);}).data.subscription.unsubscribe;});return()=>{active=false;stop?.();};},[profile.id]);
 const choose=(next:'email'|'password')=>{setMode(next);setCurrent('');setPassword('');setConfirmation('');setNonce('');setNeedsCode(false);setError('');setMessage('');setEmail(user?.new_email||'');};
 const save=async(event:FormEvent)=>{
  event.preventDefault();if(lock.current||!mode)return;lock.current=true;setBusy(true);setError('');setMessage('');
  try{const client=await getSupabaseClient();const updated=await changeCustomerCredentials(client,profile.id,mode==='email'?{kind:'email',email,currentPassword:current}:{kind:'password',password,confirmation,currentPassword:current,nonce:nonce||undefined});setUser(updated);
   setMessage(mode==='email'?(updated.email?.toLowerCase()===email.trim().toLowerCase()?'Deine bestätigte Anmeldeadresse wurde aktualisiert.':'Die Änderung wurde angefordert. Bitte prüfe die Postfächer deiner bisherigen und neuen Adresse und bestätige alle angeforderten Links. Bis zur vollständigen Bestätigung gilt deine bisherige Anmeldeadresse.'):'Dein Passwort wurde geändert. Verwende bei der nächsten Anmeldung das neue Passwort.');
   setMode(null);setCurrent('');setPassword('');setConfirmation('');setNonce('');setNeedsCode(false);
  }catch(e){setError(credentialError(e));if(e&&typeof e==='object'&&'code'in e&&['reauthentication_needed','reauthentication_not_valid'].includes(String(e.code)))setNeedsCode(true);}
  finally{lock.current=false;setBusy(false);}
 };
 const sendCode=async()=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const client=await getSupabaseClient();const {error}=await client.auth.reauthenticate();if(error)throw error;setMessage('Sicherheitscode angefordert. Bitte prüfe dein Postfach.');}catch(e){setError(credentialError(e));}finally{lock.current=false;setBusy(false);}};
 return <section className="space-y-5">
  <div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[#2c4b73]">Konto & Datenschutz</p><h2 className="mt-1 text-2xl font-bold text-[#092e5d]">Dein Zugang</h2><p className="mt-2 text-sm text-[#718195]">Ändere deine Anmeldeadresse oder dein Passwort.</p></div>
  <Card className="border-0 shadow-[0_8px_30px_rgba(18,59,105,.08)]"><CardHeader><CardTitle className="text-[#092e5d]">Zugangsdaten</CardTitle><CardDescription>Aktuelle Anmeldeadresse: <strong className="break-all text-[#173b64]">{user?.email||profile.email}</strong></CardDescription></CardHeader>
   <CardContent className="space-y-4">
    {user?.new_email&&user.new_email!==user.email&&<div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><p>Bestätigung noch offen für <strong className="break-all">{user.new_email}</strong>. Prüfe beide Postfächer und bestätige alle angeforderten Links.</p><Button type="button" variant="link" disabled={busy||loading} onClick={()=>void refresh()}>Bestätigungsstatus aktualisieren</Button></div>}
    {message&&<p role="status" className="rounded-xl bg-[#eef3f9] p-3 text-sm text-[#2c4b73]">{message}</p>}
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {!mode?<div className="flex flex-wrap gap-3"><Button variant="outline" disabled={loading||busy||!user} onClick={()=>choose('email')}><Mail/> E-Mail-Adresse ändern</Button><Button variant="outline" disabled={loading||busy||!user} onClick={()=>choose('password')}><KeyRound/> Passwort ändern</Button>{!user&&!loading&&<Button variant="outline" onClick={()=>void refresh()}>Erneut laden</Button>}</div>:
     <form onSubmit={event=>void save(event)} className="max-w-xl"><fieldset disabled={busy} className="space-y-4"><legend className="mb-4 font-bold text-[#092e5d]">{mode==='email'?'E-Mail-Adresse ändern':'Passwort ändern'}</legend>
      <input type="text" autoComplete="username" value={user?.email||profile.email} readOnly hidden/>
      {mode==='email'&&<label className="field-label">Neue E-Mail-Adresse<Input type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} required/></label>}
      <label className="field-label">Aktuelles Passwort<Input type="password" autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} required/></label>
      {mode==='password'&&<><label className="field-label">Neues Passwort<Input type="password" autoComplete="new-password" minLength={10} value={password} onChange={e=>setPassword(e.target.value)} required/></label><label className="field-label">Neues Passwort wiederholen<Input type="password" autoComplete="new-password" minLength={10} value={confirmation} onChange={e=>setConfirmation(e.target.value)} required/></label><p className="text-sm text-[#718195]">Mindestens 10 Zeichen.</p>{needsCode&&<div className="space-y-2"><Button type="button" variant="outline" onClick={()=>void sendCode()}>Sicherheitscode anfordern</Button><label className="field-label">Sicherheitscode<Input inputMode="numeric" autoComplete="one-time-code" value={nonce} onChange={e=>setNonce(e.target.value)} required/></label></div>}</>}
      {mode==='email'&&<p className="text-sm leading-5 text-[#718195]">Zugriff auf bisheriges und neues Postfach erforderlich.</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" className="bg-[#092e5d] hover:bg-[#16477c]">{busy&&<LoaderCircle className="animate-spin"/>}{mode==='email'?'Änderung anfordern':'Passwort speichern'}</Button><Button type="button" variant="outline" onClick={()=>{setMode(null);setCurrent('');setPassword('');setConfirmation('');setNonce('');setError('');}}>Abbrechen</Button></div>
     </fieldset></form>}
    <p className="text-sm leading-5 text-[#718195]">Bei fehlendem Postfachzugriff das Backoffice kontaktieren.</p>
   </CardContent></Card>
 </section>;
}
