"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {LockKeyhole,Moon} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import type {AppProfile} from './auth-gate';
import {CrmRestContext} from './crm-rest-context';
import CrmPersonalPin from './crm-personal-pin';
import {crmRestMessage,crmRestRequest,announceCrmUnlock,type RestResult} from './crm-rest-client';
import {restDeadline,restDelay,restMetadataKeys} from '../lib/crm-rest-model.mjs';
import {crmActivityKey,crmActivityExpired} from '../lib/crm-idle.mjs';
import {useCrmIdle} from './use-crm-idle';

function storedLock(userId:string){try{return sessionStorage.getItem(restMetadataKeys(userId).tab)==='locked';}catch{return false;}}
function rememberLock(userId:string,locked:boolean){try{if(locked)sessionStorage.setItem(restMetadataKeys(userId).tab,'locked');else sessionStorage.removeItem(restMetadataKeys(userId).tab);}catch{}}

export default function CrmRestBoundary({client,profile,onSignOut,children}:{client:SupabaseClient;profile:AppProfile;onSignOut:()=>Promise<void>;children:ReactNode}){
 const [mounted,setMounted]=useState(false),[ready,setReady]=useState(false),[locked,setLocked]=useState(true),[checking,setChecking]=useState(true),[status,setStatus]=useState<RestResult|null>(null);
 const [pin,setPin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reset,setReset]=useState(false),[expired,setExpired]=useState(false);
 const layer=useRef<HTMLDivElement>(null),alive=useRef(true),localLocked=useRef(false),generation=useRef(0),requestSequence=useRef(0),readyRef=useRef(false),deadline=useRef<number|null>(null),version=useRef<string|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),ending=useRef(false),pendingLock=useRef<Promise<unknown>|null>(null),channel=useRef<BroadcastChannel|null>(null);
 const signOutRef=useRef(onSignOut);signOutRef.current=onSignOut;
 const refreshRef=useRef<(allowUnlock?:boolean,expectedVersion?:string,expectedSession?:string)=>Promise<void>>(async()=>{});
 const blocked=locked||checking||!ready||expired;

 const end=useCallback(async()=>{
  if(ending.current)return;ending.current=true;localLocked.current=true;generation.current++;requestSequence.current++;
  document.documentElement.dataset.crmRest='locked';setExpired(true);setLocked(true);setPin('');rememberLock(profile.id,true);
  try{await signOutRef.current();}catch{if(alive.current)setError('Die Sitzung ist beendet. Bitte den CRM-Einstieg neu öffnen.');}
 },[profile.id]);
 const lock=useCallback(()=>{
  localLocked.current=true;generation.current++;rememberLock(profile.id,true);
  document.documentElement.dataset.crmRest='locked';setLocked(true);setPin('');setReset(false);setError('');
  try{localStorage.setItem(restMetadataKeys(profile.id).broadcast,Date.now()+':'+Math.random());}catch{}
  channel.current?.postMessage({type:'lock'});
  pendingLock.current=crmRestRequest(client,'lock').then(result=>{if(result.expired)void end();}).catch(()=>{/* The local screen remains locked even without a network acknowledgement. */});
 },[client,profile.id,end]);
 useCrmIdle(profile.id,status?.session_id,ready&&!locked&&!expired,lock);
 const refresh=useCallback(async(allowUnlock=false,expectedVersion?:string,expectedSession?:string)=>{
  const ownGeneration=generation.current,sequence=++requestSequence.current;
  try{
   const data=await crmRestRequest(client,'status');if(!alive.current||sequence!==requestSequence.current||ending.current)return;
   if(data.expired||data.reason==='session_unavailable'){await end();return;}
   if(!data.ok)throw Error(crmRestMessage(data));
   const nextDeadline=restDeadline(data,performance.now());deadline.current=nextDeadline;setStatus(data);
   // An already idle restored tab must stay covered before its first render.
   if(!readyRef.current&&!allowUnlock&&!localLocked.current&&data.session_id){
    try{if(crmActivityExpired(localStorage.getItem(crmActivityKey(profile.id,data.session_id))))lock();}catch{}
   }
   if(version.current&&data.pin_version&&version.current!==data.pin_version&&!allowUnlock){localLocked.current=true;rememberLock(profile.id,true);generation.current++;}
   version.current=data.pin_version||null;
   const confirmed=allowUnlock&&ownGeneration===generation.current&&!data.locked&&data.pin_version===expectedVersion&&(!expectedSession||data.session_id===expectedSession);
   if(confirmed){localLocked.current=false;rememberLock(profile.id,false);try{if(data.session_id)localStorage.setItem(crmActivityKey(profile.id,data.session_id),String(Date.now()));}catch{}setReset(false);setError('');if(!expectedSession)announceCrmUnlock(profile.id,data.session_id,data.pin_version);}
   if(data.pin_configured&&!data.locked&&!localLocked.current&&(ownGeneration===generation.current||confirmed)){
    readyRef.current=true;setReady(true);setLocked(false);
   }else setLocked(true);
   setChecking(false);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>void refreshRef.current(),restDelay(nextDeadline,performance.now()));
  }catch(failure){
   if(!alive.current||sequence!==requestSequence.current||ending.current)return;
   if(deadline.current!==null&&performance.now()>=deadline.current){await end();return;}
   setError(failure instanceof Error?failure.message:'Die Sitzung konnte gerade nicht geprüft werden.');
   if(!readyRef.current)setLocked(true);
   setChecking(false);
   if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void refreshRef.current(),15000);
  }
 },[client,profile.id,end,lock]);
 refreshRef.current=refresh;

 useEffect(()=>{
  alive.current=true;localLocked.current=storedLock(profile.id);setMounted(true);void refreshRef.current();
  const externalLock=()=>{localLocked.current=true;generation.current++;rememberLock(profile.id,true);document.documentElement.dataset.crmRest='locked';setLocked(true);setPin('');setReset(false);};
  const externalUnlock=async(message:unknown)=>{
   if(!message||typeof message!=='object')return;
   const event=message as {type?:string;session_id?:string;pin_version?:string};
   if(event.type!=='unlock'||typeof event.session_id!=='string'||typeof event.pin_version!=='string')return;
   const ownGeneration=generation.current;
   await pendingLock.current;
   if(!alive.current||ownGeneration!==generation.current)return;
   // Notifications only trigger a server check. They never authorize a PIN
   // unlock themselves, or unlock another browser's authentication session.
   await refreshRef.current(true,event.pin_version,event.session_id);
  };
  const storage=(event:StorageEvent)=>{if(event.key===restMetadataKeys(profile.id).broadcast&&event.newValue)externalLock();else if(event.key===restMetadataKeys(profile.id).unlock&&event.newValue){try{void externalUnlock(JSON.parse(event.newValue));}catch{}}};
  try{channel.current=new BroadcastChannel(restMetadataKeys(profile.id).broadcast);channel.current.onmessage=event=>{if(event.data?.type==='lock')externalLock();else if(event.data?.type==='unlock')void externalUnlock(event.data);};}catch{}
  // Leaving a tab is not a lock action. Recheck the session on return without
  // covering an already unlocked workspace; the idle timer enforces 60 minutes.
  const visibility=()=>{if(!document.hidden)void refreshRef.current();};
  window.addEventListener('storage',storage);document.addEventListener('visibilitychange',visibility);
  const focus=()=>void refreshRef.current();window.addEventListener('focus',focus);
  return()=>{alive.current=false;if(timer.current)clearTimeout(timer.current);channel.current?.close();channel.current=null;window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',focus);document.documentElement.removeAttribute('data-crm-rest');};
 },[profile.id]);

 useLayoutEffect(()=>{
  if(!mounted)return;
  if(!blocked){document.documentElement.removeAttribute('data-crm-rest');return;}
  document.documentElement.dataset.crmRest='locked';
  const root=layer.current;if(!root)return;
  const title=document.title;document.title='Ruhemodus · Löwen Assurance';
  let redirecting=false;
  const focusFirst=()=>{if(redirecting)return;redirecting=true;try{const element=root.querySelector<HTMLElement>('input:not([disabled]),button:not([disabled])');element?.focus();}finally{redirecting=false;}};
  const focusGuard=(event:FocusEvent)=>{event.stopImmediatePropagation();if(!root.contains(event.target as Node))focusFirst();};
  const keyGuard=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();return;}
   if(event.key==='Tab'){
    const fields=[...root.querySelectorAll<HTMLElement>('input:not([disabled]),button:not([disabled]),a[href]')].filter(element=>element.getClientRects().length>0);
    if(!fields.length)return;event.preventDefault();event.stopImmediatePropagation();const current=fields.indexOf(document.activeElement as HTMLElement);fields[(current+(event.shiftKey?-1:1)+fields.length)%fields.length]?.focus();
   }
  };
  // Open Radix dialogs retain their state. They may otherwise hide this new
  // layer from assistive technology or try to trap focus in their hidden form.
  const ensureAccessible=()=>{if(root.getAttribute('aria-hidden')==='true')root.setAttribute('aria-hidden','false');if(root.hasAttribute('inert'))root.removeAttribute('inert');};
  ensureAccessible();const observer=new MutationObserver(ensureAccessible);observer.observe(root,{attributes:true,attributeFilter:['aria-hidden','inert']});
  document.addEventListener('focusin',focusGuard,true);document.addEventListener('focusout',focusGuard,true);document.addEventListener('keydown',keyGuard,true);focusFirst();
  return()=>{observer.disconnect();document.removeEventListener('focusin',focusGuard,true);document.removeEventListener('focusout',focusGuard,true);document.removeEventListener('keydown',keyGuard,true);document.title=title;};
 },[blocked,mounted,reset,status?.pin_configured]);

 async function unlock(event:FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError('');const ownGeneration=generation.current;
  try{
   await pendingLock.current;
   const result=await crmRestRequest(client,'verify_pin',pin);setPin('');
   if(result.expired||result.reason==='session_unavailable'){await end();return;}
   if(!result.ok)throw Error(crmRestMessage(result));
   if(ownGeneration!==generation.current)throw Error('Der Ruhemodus wurde erneut aktiviert. Bitte die PIN nochmals eingeben.');
   await refresh(true,result.pin_version!);
  }catch(failure){setPin('');if(alive.current)setError(failure instanceof Error?failure.message:'Die PIN konnte nicht bestätigt werden.');}
  finally{if(alive.current)setBusy(false);}
 }
 const completedPin=(nextVersion:string)=>{generation.current++;try{localStorage.setItem(restMetadataKeys(profile.id).broadcast,Date.now()+':'+Math.random());}catch{}channel.current?.postMessage({type:'lock'});void refresh(true,nextVersion);};

 return <CrmRestContext.Provider value={{lock,signOut:onSignOut}}>{ready&&<div inert={blocked?true:undefined} aria-hidden={blocked?true:undefined}>{children}</div>}{mounted&&createPortal(<div ref={layer} data-crm-rest-layer="true" hidden={!blocked} aria-hidden={!blocked} role="dialog" aria-modal="true" aria-labelledby="crm-rest-title" className="crm-rest-layer auth-screen" onPointerDownCapture={event=>event.stopPropagation()} onMouseDownCapture={event=>event.stopPropagation()} onTouchStartCapture={event=>event.stopPropagation()} onWheelCapture={event=>event.stopPropagation()} onTouchMoveCapture={event=>event.stopPropagation()}>
  <section className="mx-auto w-full max-w-md rounded-2xl border border-white/15 bg-white p-6 shadow-2xl sm:p-8"><div className="mb-5 flex items-center gap-3"><img src="/loewenass-icon.png" alt="" className="size-10 object-contain"/><p className="text-xs font-semibold uppercase tracking-widest text-[#718195]">Löwen Assurance · CRM</p></div><div className="mb-4 flex items-center gap-3 text-[#163a70]"><Moon className="size-6"/><h1 id="crm-rest-title" className="text-2xl font-semibold">{expired?'Sitzung beendet':checking?'Sitzung prüfen':!status?.pin_configured&&status?'Persönliche PIN einrichten':reset?'Persönliche PIN ändern':'Ruhemodus'}</h1></div>
  {checking?<p role="status" className="py-4 text-sm text-slate-600">Sitzung wird geprüft …</p>:status&&(!status.pin_configured||reset)?<CrmPersonalPin client={client} email={profile.email} userId={profile.id} reset={reset} canSet={status.can_set_pin} onDone={completedPin} onCancel={reset?()=>setReset(false):undefined}/>:status?.pin_configured&&!expired?<><p className="mb-5 text-sm leading-6 text-slate-600">Mit deiner persönlichen PIN entsperren.</p><form onSubmit={unlock} className="space-y-4"><label className="field-label">Persönliche CRM-PIN<Input type="password" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} autoComplete="off" value={pin} onChange={event=>setPin(event.target.value.replace(/\D/g,''))} disabled={busy} required/></label><Button className="w-full bg-[#163a70] text-white" disabled={busy||pin.length!==4}><LockKeyhole/>{busy?'Wird geprüft …':'Ruhemodus beenden'}</Button></form><Button type="button" variant="ghost" className="mt-2 w-full" disabled={busy} onClick={()=>{setReset(true);setError('');}}>PIN ändern oder vergessen?</Button></>:null}
  {error&&<p role="alert" className="mt-4 text-sm leading-6 text-red-800">{error}</p>}{!status&&<Button variant="outline" className="mt-4 w-full" onClick={()=>void refresh()}>Erneut prüfen</Button>}<Button type="button" variant="outline" className="mt-4 w-full" onClick={()=>void signOutRef.current()}>Abmelden</Button>{status?.expires_at&&!expired&&<p className="mt-5 text-xs leading-5 text-[#82909c]">Angemeldet bis {new Date(status.expires_at).toLocaleString('de-DE',{timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})} Uhr. Die automatische Abmeldung erfolgt nach zwölf Stunden; PIN-Entsperren verlängert diese Zeit nicht.</p>}
  </section>
 </div>,document.body)}</CrmRestContext.Provider>;
}
