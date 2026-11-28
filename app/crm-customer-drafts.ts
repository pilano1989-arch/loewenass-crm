const pending=new Set<string>();
const listeners=new Set<()=>void>();let saving=0,last='',failed=false;
const notify=()=>listeners.forEach(fn=>fn());
const warn=(e:BeforeUnloadEvent)=>{if(pending.size||saving){e.preventDefault();e.returnValue='';}};
export function markCustomerDraft(key:string,dirty:boolean){const before=pending.size;if(dirty)pending.add(key);else pending.delete(key);if(before!==pending.size){if(typeof window!=='undefined'){window.removeEventListener('beforeunload',warn);if(pending.size||saving)window.addEventListener('beforeunload',warn);}notify();}}
export const subscribeDrafts=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
export const draftSnapshot=()=>[pending.size,saving,last,failed?'error':''].join('|');
export async function withSaveFeedback<T>(write:boolean,run:()=>Promise<T>):Promise<T>{
 if(!write)return run();saving++;failed=false;if(typeof window!=='undefined')window.addEventListener('beforeunload',warn);notify();
 try{const result=await run();last=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/Berlin'}).format(new Date());return result;}
 catch(e){failed=true;throw e;}finally{saving--;if(typeof window!=='undefined'&&!pending.size&&!saving)window.removeEventListener('beforeunload',warn);notify();}
}
export function mayLeaveCustomer(){return !saving&&(!pending.size||window.confirm('Ungespeicherte Änderungen verwerfen?'));}
