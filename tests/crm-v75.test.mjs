import assert from 'node:assert/strict';
import test from 'node:test';
import {CAREER_LEVELS,ownTeam,validTeam,publishMessage,forwardDraft,seedTeam,restoreTeam,visibleMessages,labelFor} from '../app/crm-team-model.mjs';
import {workspaceDestination,isCrmPath} from '../app/crm-routing.mjs';
test('shared entry sends every internal role to CRM while retaining customer deep links',()=>{
 for(const role of ['admin','backoffice','advisor']){
  assert.equal(workspaceDestination(role,'/','?page=customers&customer=abc&tab=profile'),'/crm/partner?page=customers&customer=abc&tab=profile');
  assert.equal(workspaceDestination(role,'/crm','?page=team'),null);
  assert.equal(workspaceDestination(role,'/crm/'),null);
 }
 assert.equal(workspaceDestination('customer','/'),null);
 assert.equal(workspaceDestination('customer','/crm','?page=operations'),'/app/login');
 assert.equal(workspaceDestination('admin','/','?workspace=crm&page=quality'),'/crm/partner?page=quality');
 assert.equal(workspaceDestination('customer','/crm/'),'/app/login');
 assert.equal(isCrmPath('/crm-unsafe'),false);
});
test('all nine career abbreviations and corrected stage order',()=>{
 assert.deepEqual(CAREER_LEVELS.map(level=>level[0]),['FA','FB','TL','OL','DL','RL','VD','VD+','GM']);
 assert.equal(CAREER_LEVELS[0][1],'Finanzassistenz');assert.equal(CAREER_LEVELS[3][1],'Organisationsleiter');assert.equal(CAREER_LEVELS[4][1],'Direktionsleiter');
});
test('own team follows direct and indirect assignments, excluding other branches',()=>{
 const {members}=seedTeam();assert.equal(ownTeam(members,'alex').length,8);
 assert.deepEqual(ownTeam(members,'v1').map(member=>member.id).sort(),['v3','v4','v7']);
 assert.deepEqual(ownTeam(members,'v2').map(member=>member.id).sort(),['v5','v6','v8']);
 assert.equal(ownTeam(members,'v4').length,0);
 members.find(member=>member.id==='v4').lead='v2';assert.equal(ownTeam(members,'v1').length,2);
});
test('assignment cycles, missing leaders, duplicate IDs and invalid stages are rejected',()=>{
 const {members}=seedTeam();assert.ok(validTeam(members));
 const cycle=structuredClone(members);cycle[0].lead='v3';assert.equal(validTeam(cycle),false);
 const missing=structuredClone(members);missing[0].lead='missing';assert.equal(validTeam(missing),false);
 const duplicate=structuredClone(members);duplicate[1].id='v1';assert.equal(validTeam(duplicate),false);
 for(const level of [0,10,1.5,NaN]){const invalid=structuredClone(members);invalid[0].level=level;assert.equal(validTeam(invalid),false);}
});
test('VD+ and GM appear after names without commission or advancement rules',()=>{
 const {members}=seedTeam();members[0].level=8;assert.equal(labelFor(members,'v1'),'Marie Hoffmann · VD+');members[0].level=9;assert.equal(labelFor(members,'v1'),'Marie Hoffmann · GM');
});
test('publication uses exact selected own-team recipients and records actual demo sender',()=>{
 const {members}=seedTeam();const result=publishMessage({subject:' Info ',body:' Nachricht ',targets:['v3','v2','v3','v7'],required:true},members,'v1','test','2026-11-02T12:00:00Z');
 assert.deepEqual(result.targets,['v3','v7']);assert.equal(result.authorId,'v1');assert.equal(result.subject,'Info');assert.deepEqual(result.ack,[]);
 assert.throws(()=>publishMessage({subject:'x',body:'y',targets:['v2']},members,'v1','test','date'));
 assert.throws(()=>publishMessage({subject:' ',body:'y',targets:['v3']},members,'v1','test','date'));
});
test('forward preserves original author and date, starts a fresh acknowledgement',()=>{
 const {members,messages}=seedTeam();const draft=forwardDraft(messages[0]);draft.targets=['v3','v4','v7'];
 const forwarded=publishMessage(draft,members,'v1','forward','2026-11-02T15:00:00Z');
 assert.equal(forwarded.subject,'WG: '+messages[0].subject);assert.equal(forwarded.body,messages[0].body);
 assert.equal(forwarded.originalAuthor,messages[0].author);assert.equal(forwarded.originalDate,messages[0].date);assert.deepEqual(forwarded.ack,[]);
 assert.equal(forwardDraft(forwarded).subject,forwarded.subject);
});
test('unrelated demo branch does not receive individual messages',()=>{
 const {members,messages}=seedTeam();const message=publishMessage({subject:'x',body:'y',targets:['v7']},members,'v1','private','date');messages.unshift(message);
 assert.ok(visibleMessages(messages,'v1').some(item=>item.id==='private'));assert.ok(visibleMessages(messages,'v7').some(item=>item.id==='private'));assert.ok(!visibleMessages(messages,'v2').some(item=>item.id==='private'));
});
test('stored demo state preserves edits while rejecting corrupt hierarchy',()=>{
 const state=seedTeam();state.members[0].level=8;state.messages[0].ack=['v3'];const restored=restoreTeam(JSON.parse(JSON.stringify(state)));
 assert.equal(restored.members[0].level,8);assert.deepEqual(restored.messages[0].ack,['v3']);
 state.members[0].lead='v3';assert.ok(validTeam(restoreTeam(state).members));
 const bad=seedTeam();bad.messages[0].ack=['unknown'];assert.ok(!restoreTeam(bad).messages.some(message=>message.id==='m1'));
});
