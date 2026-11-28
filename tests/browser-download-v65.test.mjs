import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareBrowserDownload,startBrowserDownload} from '../lib/browser-download.mjs';
test('download clicks a connected anchor, preserves filename and keeps the fallback URL usable',async()=>{
 const bytes=new Uint8Array([80,75,3,4,1,2,3]);
 const blob=new Blob([bytes],{type:'application/octet-stream'});
 blob.downloadName='Müller – Ihre persönlichen Unterlagen.zip';
 const file=prepareBrowserDownload(blob),events=[],timers=[];
 const previousDocument=globalThis.document,previousTimeout=globalThis.setTimeout;
 const anchor={style:{},connected:false,click(){assert.equal(this.connected,true);events.push('click');},remove(){this.connected=false;events.push('remove');}};
 globalThis.document={createElement:()=>anchor,body:{appendChild(a){a.connected=true;events.push('append');}}};
 globalThis.setTimeout=(fn)=>{timers.push(fn);return 1;};
 try{
  startBrowserDownload(file);assert.deepEqual(events,['append','click']);assert.equal(anchor.download,blob.downloadName);assert.equal(anchor.href,file.url);
  assert.deepEqual(new Uint8Array(await (await fetch(file.url)).arrayBuffer()),bytes);
  timers.forEach(fn=>fn());assert.equal(anchor.connected,false);
  assert.equal((await fetch(file.url)).ok,true,'visible manual link must still work after automatic click');
  file.dispose();file.dispose();await assert.rejects(fetch(file.url));
 }finally{globalThis.document=previousDocument;globalThis.setTimeout=previousTimeout;file.dispose();}
});
test('empty or non-binary responses cannot be offered as a successful download',()=>{
 assert.throws(()=>prepareBrowserDownload({error:'failed'}),/nicht vollständig/);
 assert.throws(()=>prepareBrowserDownload(new Blob([])),/nicht vollständig/);
});
