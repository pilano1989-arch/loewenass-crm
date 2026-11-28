import test from 'node:test';
import assert from 'node:assert/strict';
import {mayResumeCrmSession,CRM_SESSION_MS} from '../lib/crm-rest-model.mjs';
import {crmActivityExpired,CRM_IDLE_MS} from '../lib/crm-idle.mjs';
const valid={ok:true,expired:false,pin_configured:true,locked:false,session_id:'verified-session',pin_version:'verified-pin',remaining_ms:CRM_SESSION_MS-1000};
test('a PIN-verified browser session resumes without a new PIN even after repeated token refreshes or tab restores',()=>{
 for(const elapsed of [1,10*60*1000,59*60*1000,6*60*60*1000,CRM_SESSION_MS-1])assert.equal(mayResumeCrmSession({...valid,remaining_ms:CRM_SESSION_MS-elapsed}),true);
});
test('a lock, PIN change, missing server evidence, expired session or failed status check cannot authorize resume',()=>{
 for(const changed of [null,{}, {...valid,ok:false},{...valid,expired:true},{...valid,locked:true},{...valid,pin_configured:false},{...valid,pin_version:null},{...valid,session_id:undefined},{...valid,remaining_ms:0},{...valid,remaining_ms:NaN},{...valid,remaining_ms:CRM_SESSION_MS+1},{...valid,remaining_ms:String(CRM_SESSION_MS)}])assert.equal(mayResumeCrmSession(changed),false);
});
test('an already idle tab is covered before restoring its customer workspace, without an early ten-minute lock',()=>{
 const now=10*CRM_IDLE_MS;
 assert.equal(crmActivityExpired(String(now-10*60*1000),now),false);
 assert.equal(crmActivityExpired(String(now-CRM_IDLE_MS+1),now),false);
 assert.equal(crmActivityExpired(String(now-CRM_IDLE_MS),now),true);
 assert.equal(crmActivityExpired(String(now-2*CRM_IDLE_MS),now),true);
 for(const value of [null,'', 'invalid',Infinity,String(now+1)])assert.equal(crmActivityExpired(value,now),false);
});
