export const CRM_IDLE_MS=60*60*1000;
export const crmActivityKey=(userId,sessionId)=>'la-crm-activity:'+userId+':'+sessionId;
export function crmActivityExpired(value,now=Date.now()){
 const timestamp=Number(value);
 return Number.isFinite(timestamp)&&timestamp>0&&timestamp<=now&&now-timestamp>=CRM_IDLE_MS;
}

// Only human activity advances this clock; network polling and token refresh do not.
/** @param {{onIdle:()=>void,read?:()=>string|number|null,write?:(value:number)=>void,now?:()=>number,monotonicNow?:()=>number,setTimer?:(callback:()=>void,delay:number)=>any,clearTimer?:(timer:any)=>void,timeoutMs?:number}} options */
export function createCrmIdleTimer({onIdle,read=()=>null,write=()=>{},now=Date.now,monotonicNow=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout,timeoutMs=CRM_IDLE_MS}){
 let stopped=false,timer=null,lastWall=now(),lastMono=monotonicNow();
 const stored=()=>{try{const value=Number(read());return Number.isFinite(value)&&value>0&&value<=now()?value:null;}catch{return null;}};
 const initial=stored();if(initial!==null)lastWall=initial;else try{write(lastWall);}catch{}
 function elapsed(){
  const shared=stored();
  if(shared!==null&&shared>lastWall){lastWall=shared;lastMono=monotonicNow()-Math.max(0,now()-shared);}
  return Math.max(0,now()-lastWall,monotonicNow()-lastMono);
 }
 function check(){
  if(stopped)return false;
  if(elapsed()<timeoutMs)return true;
  stopped=true;if(timer!==null)clearTimer(timer);onIdle();return false;
 }
 function schedule(){if(timer!==null)clearTimer(timer);if(check())timer=setTimer(schedule,Math.max(1,Math.min(60000,timeoutMs-elapsed())));}
 function activity(){if(!check())return;lastWall=now();lastMono=monotonicNow();try{write(lastWall);}catch{}schedule();}
 schedule();
 return {activity,check:()=>{schedule();return !stopped;},dispose(){stopped=true;if(timer!==null)clearTimer(timer);}};
}
