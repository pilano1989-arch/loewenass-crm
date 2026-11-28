import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../app/auth-link.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {completeSupabaseAuthLink}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const current={user:{id:'test-current'}}, linked={user:{id:'test-linked'}};
async function run(t,query,{error=null,session=linked}={}) {
 const calls=[];const clean=[];
 t.mock.method(globalThis,'fetch',async()=>{throw Error('Network forbidden');});
 const oldWindow=globalThis.window,oldDocument=globalThis.document;
 globalThis.window={location:{href:'https://example.test/aktivieren'+query},history:{replaceState:(_a,_b,path)=>clean.push(path)}};
 globalThis.document={title:'Test'};
 t.after(()=>{globalThis.window=oldWindow;globalThis.document=oldDocument;});
 const auth={getSession:async()=>({data:{session:current}})};
 for(const method of ['exchangeCodeForSession','verifyOtp','setSession'])auth[method]=async value=>{calls.push([method,value]);return {data:{session},error};};
 return {result:await completeSupabaseAuthLink({auth}),calls,clean};
}
for(const [query,method,arg] of [
 ['?code=TEST-CODE','exchangeCodeForSession','TEST-CODE'],
 ['#token_hash=TEST-HASH&type=invite','verifyOtp',{token_hash:'TEST-HASH',type:'invite'}],
 ['#token_hash=TEST-HASH&type=recovery','verifyOtp',{token_hash:'TEST-HASH',type:'recovery'}],
 ['?token_hash=TEST-HASH&type=invite','verifyOtp',{token_hash:'TEST-HASH',type:'invite'}],
 ['?token_hash=TEST-HASH&type=recovery','verifyOtp',{token_hash:'TEST-HASH',type:'recovery'}],
 ['#access_token=TEST-ACCESS&refresh_token=TEST-REFRESH','setSession',{access_token:'TEST-ACCESS',refresh_token:'TEST-REFRESH'}],
])test('auth link completes and removes tokens: '+method+query.slice(0,22),async t=>{
 const {result,calls,clean}=await run(t,query);assert.equal(result.session,linked);assert.equal(result.previousSession,current);assert.equal(result.error,null);assert.deepEqual(calls,[[method,arg]]);assert.deepEqual(clean,['/aktivieren']);
});
for(const query of ['', '?token_hash=TEST&type=untrusted','#access_token=TEST'])test('existing session cannot validate incomplete link '+query,async t=>{
 const {result,calls}=await run(t,query);assert.equal(result.session,null);assert.equal(result.error,'missing_auth_link');assert.deepEqual(calls,[]);
});
test('expired code does not reuse the existing session',async t=>{
 const {result,clean}=await run(t,'?code=expired',{error:{message:'expired'},session:null});assert.equal(result.session,null);assert.equal(result.error,'expired');assert.deepEqual(clean,[]);
});
test('provider error bypasses session exchange',async t=>{
 const {result,calls}=await run(t,'?error_description=Link%20expired&code=test');assert.equal(result.error,'Link expired');assert.deepEqual(calls,[]);
});

test('email change token hash can confirm one step without pretending to have a completed session',async t=>{
 const {result,clean}=await run(t,'?token_hash=QA&type=email_change',{session:null});assert.equal(result.pendingEmailChange,true);assert.equal(result.session,null);assert.equal(result.error,null);assert.deepEqual(clean,['/aktivieren']);
});
test('double email confirmation redirect only shows pending guidance, never reuses another session',async t=>{
 const {result,calls}=await run(t,'?message='+encodeURIComponent('Confirmation link accepted. Please proceed to confirm link sent to the other email'));
 assert.equal(result.pendingEmailChange,true);assert.equal(result.session,null);assert.deepEqual(calls,[]);
});
test('final email change uses the verified link session and marks the flow',async t=>{
 const {result}=await run(t,'#access_token=QA&refresh_token=QA&type=email_change');assert.equal(result.emailChange,true);assert.equal(result.pendingEmailChange,undefined);assert.equal(result.session,linked);
});
test('fragment errors take precedence over tokens and never reuse the previous session',async t=>{
 const {result,calls}=await run(t,'#error=access_denied&error_description=Link%20expired&access_token=QA&refresh_token=QA');assert.equal(result.error,'Link expired');assert.equal(result.session,null);assert.deepEqual(calls,[]);
});
