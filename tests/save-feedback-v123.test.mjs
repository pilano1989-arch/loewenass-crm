import test,{after} from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import {createServer} from 'vite';
const root=fileURLToPath(new URL('..',import.meta.url)),vite=await createServer({appType:'custom',configFile:false,root,server:{middlewareMode:true,ws:false}});after(()=>vite.close());
const {markCustomerDraft,draftSnapshot,subscribeDrafts,withSaveFeedback,mayLeaveCustomer}=await vite.ssrLoadModule('/app/crm-customer-drafts.ts');
test('save feedback waits for confirmation, retains drafts on failure and distinguishes reads from writes',async()=>{
 const old=globalThis.window;let prompts=0,notifications=0;globalThis.window={addEventListener(){},removeEventListener(){},confirm(){prompts++;return false;}};
 const stop=subscribeDrafts(()=>notifications++);try{
  markCustomerDraft('customer-a',true);assert.equal(draftSnapshot().split('|')[0],'1');assert.equal(mayLeaveCustomer(),false);assert.equal(prompts,1);
  let finish;const pending=withSaveFeedback(true,()=>new Promise(resolve=>finish=resolve));assert.equal(draftSnapshot().split('|')[1],'1');assert.equal(mayLeaveCustomer(),false);assert.equal(prompts,1,'A pending write cannot be discarded');finish({confirmed:true});await pending;
  const confirmed=draftSnapshot().split('|')[2];assert(confirmed);assert.equal(draftSnapshot().split('|')[0],'1','A server acknowledgement does not clear unrelated local edits');
  await assert.rejects(()=>withSaveFeedback(true,async()=>{throw Error('connection failed');}),/connection failed/);let state=draftSnapshot().split('|');assert.equal(state[2],confirmed);assert.equal(state[3],'error');assert.equal(state[0],'1');
  await withSaveFeedback(false,async()=>({read:true}));assert.equal(draftSnapshot().split('|')[3],'error','Reading data is not a successful save');
  markCustomerDraft('customer-a',false);await withSaveFeedback(true,async()=>({confirmed:true}));assert.equal(draftSnapshot().split('|')[3],'');assert.equal(mayLeaveCustomer(),true);assert(notifications>=5);
 }finally{stop();globalThis.window=old;markCustomerDraft('customer-a',false);}
});
