"use client";
import {useEffect} from 'react';
import {createCrmIdleTimer,crmActivityKey} from '../lib/crm-idle.mjs';

export function useCrmIdle(userId:string,sessionId:string|undefined,enabled:boolean,onIdle:()=>void){
 useEffect(()=>{
  if(!enabled||!sessionId)return;
  const key=crmActivityKey(userId,sessionId);
  const timer=createCrmIdleTimer({onIdle,read:()=>localStorage.getItem(key),write:(value:number)=>localStorage.setItem(key,String(value))});
  let lastMove=0;
  const activity=(event:Event)=>{
   if(!event.isTrusted||document.hidden)return;
   if(event.type==='pointermove'){const current=performance.now();if(current-lastMove<1000)return;lastMove=current;}
   timer.activity();
  };
  const recheck=()=>{if(!document.hidden)timer.check();};
  const storage=(event:StorageEvent)=>{if(event.key===key)timer.check();};
  const events=['pointerdown','pointermove','keydown','wheel','touchstart','touchmove','input'];
  for(const name of events)window.addEventListener(name,activity,{capture:true,passive:true});
  document.addEventListener('visibilitychange',recheck);window.addEventListener('focus',recheck);window.addEventListener('storage',storage);
  return()=>{timer.dispose();for(const name of events)window.removeEventListener(name,activity,true);document.removeEventListener('visibilitychange',recheck);window.removeEventListener('focus',recheck);window.removeEventListener('storage',storage);};
 },[userId,sessionId,enabled,onIdle]);
}
