import test from 'node:test';
import assert from 'node:assert/strict';
import {createCrmIdleTimer,CRM_IDLE_MS,crmActivityKey} from '../lib/crm-idle.mjs';

function fixture(persisted=null){
 let wall=10000000,mono=0,stored=persisted,locks=0,nextId=0;const jobs=new Map();
 const timer=createCrmIdleTimer({onIdle:()=>locks++,now:()=>wall,monotonicNow:()=>mono,read:()=>stored,write:value=>{stored=value;},setTimer:(callback,delay)=>{const id=++nextId;jobs.set(id,{callback,due:mono+delay});return id;},clearTimer:id=>jobs.delete(id)});
 function advance(ms){const target=mono+ms;while(jobs.size){const [id,job]=[...jobs].sort((a,b)=>a[1].due-b[1].due)[0];if(job.due>target)break;const delta=job.due-mono;mono+=delta;wall+=delta;jobs.delete(id);job.callback();}wall+=target-mono;mono=target;}
 return {timer,advance,get locks(){return locks;},get wall(){return wall;},get stored(){return stored;},externalActivity(value){stored=value;timer.check();},sleep(ms){wall+=ms;timer.check();}};
}
test('exactly one hour without activity locks once; status checks do not restart it',()=>{
 const f=fixture();f.advance(CRM_IDLE_MS-1);for(let i=0;i<10;i++)f.timer.check();assert.equal(f.locks,0);f.advance(1);assert.equal(f.locks,1);f.advance(CRM_IDLE_MS);f.timer.activity();assert.equal(f.locks,1);
});
test('real activity and another tab restart inactivity; already expired input cannot silently reopen',()=>{
 const f=fixture();f.advance(59*60000);f.timer.activity();f.advance(59*60000);assert.equal(f.locks,0);f.externalActivity(f.wall);f.advance(CRM_IDLE_MS-1);assert.equal(f.locks,0);f.advance(1);assert.equal(f.locks,1);f.timer.activity();assert.equal(f.locks,1);
});
test('sleep, reload and the independent monotonic clock do not erase elapsed idle time',()=>{
 const slept=fixture();slept.sleep(CRM_IDLE_MS);assert.equal(slept.locks,1);
 const reloaded=fixture(10000000-CRM_IDLE_MS);assert.equal(reloaded.locks,1);
 const f=fixture();f.advance(CRM_IDLE_MS-1);f.timer.dispose();f.advance(100);assert.equal(f.locks,0);
 assert.notEqual(crmActivityKey('a','session'),crmActivityKey('b','session'));assert.notEqual(crmActivityKey('a','first'),crmActivityKey('a','second'));
});
