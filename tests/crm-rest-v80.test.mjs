import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CRM_SESSION_MS,restDeadline,restDelay,restMetadataKeys} from '../lib/crm-rest-model.mjs';
import {CRM_LINK_GROUPS} from '../lib/crm-links-config.mjs';
test('server deadline preserves twelve hours regardless of wall-clock, PIN events or tab changes',()=>{
 const start=1000,deadline=restDeadline({remaining_ms:CRM_SESSION_MS},start);
 assert.equal(deadline,start+43200000);
 assert.equal(restDelay(deadline,start),60000);
 assert.equal(restDelay(deadline,deadline-1000),1000);
 assert.equal(restDelay(deadline,deadline),250);
 assert.throws(()=>restDeadline({remaining_ms:-1},start));assert.throws(()=>restDeadline({remaining_ms:Infinity},start));
 assert.notDeepEqual(restMetadataKeys('first'),restMetadataKeys('second'));
});
test('qualification is between portals and advice; normal PIN gate is still present',async()=>{
 assert.deepEqual(CRM_LINK_GROUPS.map(group=>group.id),['portals','qualification','collections']);
 const auth=await readFile(new URL('../app/auth-gate.tsx',import.meta.url),'utf8');
 assert.match(auth,/pinUser!==profile.id/);assert.match(auth,/CrmRestBoundary/);
 const source=await readFile(new URL('../app/crm-pin.tsx',import.meta.url),'utf8');assert.match(source,/status.pin_configured/);assert.match(source,/'verify_pin'/);
});
