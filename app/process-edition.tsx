'use client';

import {useEffect,useState} from 'react';
import {getSupabaseClient} from './supabase';

type Value = null | string | number | boolean | Value[] | {[key:string]:Value};
type Snapshot = {before:Value; after:Value; reason:string};
type Change = {field:string; before:string; after:string};
const labels:Record<string,string> = {definition:'Vorlage',materials:'Prozessunterlagen',documents:'Dokumente',steps:'Schritte',checks:'Checkliste',fields:'Felder',title:'Bezeichnung',label:'Bezeichnung',description:'Beschreibung',tree_parent:'Übergeordnet',document_id:'Dokument',filename:'Dateiname',fingerprint:'Prüfsumme',source_reference:'Fundstelle',status:'Status',versions:'Fassungen',valid_from:'Gültig ab',calendly_url:'Terminlink',provenexpert_url:'Bewertungslink',document_required:'Pflichtnachweis',mode:'Verwendungsart',version:'Fassung',archived:'Archiviert',path:'Ablage',size:'Größe',authority:'Freigabestelle',todos:'Aufgaben'};
function objectOf(value:Value|undefined):value is {[key:string]:Value}{return typeof value==='object'&&value!==null&&!Array.isArray(value);}
function ident(value:Value){return objectOf(value)?String(value.id??value.document_id??''):'';}
function display(value:Value|undefined):string{
  if(value==null||value==='')return '–';
  if(typeof value==='boolean')return value?'Ja':'Nein';
  if(objectOf(value))return String(value.title??value.label??value.filename??value.document_id??value.id??JSON.stringify(value));
  return Array.isArray(value)?value.map(display).join(', '):String(value);
}
function compare(a:Value|undefined,b:Value|undefined,path:string[],result:Change[]){
  if(JSON.stringify(a)===JSON.stringify(b))return;
  if(objectOf(a)&&objectOf(b)){
    for(const k of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[k],b[k],[...path,labels[k]??k],result);
    return;
  }
  if(Array.isArray(a)&&Array.isArray(b)&&[...a,...b].every(v=>ident(v))){
    const old=new Map(a.map(v=>[ident(v),v])),next=new Map(b.map(v=>[ident(v),v]));
    const oldOrder=a.filter(v=>next.has(ident(v))),newOrder=b.filter(v=>old.has(ident(v)));
    if(oldOrder.map(ident).join('|')!==newOrder.map(ident).join('|'))result.push({field:[...path,'Reihenfolge'].join(' › '),before:oldOrder.map(display).join(' → '),after:newOrder.map(display).join(' → ')});
    for(const id of new Set([...old.keys(),...next.keys()]))compare(old.get(id),next.get(id),[...path,display(next.get(id)??old.get(id))],result);
    return;
  }
  result.push({field:path.join(' › ')||'Quellstand',before:display(a),after:display(b)});
}

export default function ProcessEdition({id}:{id:string}){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
  useEffect(()=>{let live=true;setError('');setSnapshot(null);
    void (async()=>{const c=await getSupabaseClient();const {data,error}=await c.rpc('la_process_register_v177',{p_action:'get',p_id:id});
      if(error||!data)throw Error('Der dokumentierte Quellstand konnte nicht geladen werden.');if(live)setSnapshot(data);})().catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;};
  },[id,attempt]);
  if(error)return <p role="alert">{error} <button type="button" className="underline" onClick={()=>retry(n=>n+1)}>Erneut laden</button></p>;
  if(!snapshot)return <p role="status">Änderungsvergleich wird geladen …</p>;
  const changes:Change[]=[];compare(snapshot.before,snapshot.after,[],changes);
  return <section className="space-y-2 rounded-xl border p-4"><h3 className="font-semibold">Änderung am Quellstand</h3><p className="text-sm">{snapshot.reason}</p>
    <ul className="max-h-64 space-y-3 overflow-auto text-sm">{changes.map((change,i)=><li key={i}><strong>{change.field}</strong><dl className="grid grid-cols-[auto_1fr] gap-x-2 break-words"><dt>Bisher</dt><dd className="min-w-0 break-all text-slate-600">{change.before}</dd><dt>Neu</dt><dd className="min-w-0 break-all">{change.after}</dd></dl></li>)}</ul>
    <details><summary className="cursor-pointer text-sm">Vollständigen Quellstand ansehen</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(snapshot.after,null,2)}</pre></details>
  </section>;
}
