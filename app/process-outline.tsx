'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { markCustomerDraft, withSaveFeedback } from './crm-customer-drafts';
import { defaultWorkflowClient, type ClientProvider } from './crm-workflow-api';
import ProcessTree, { type ProcessNode } from './process-tree';

type Outline = { nodes: ProcessNode[]; revision: number };
const linked = new Set(['customer','onboarding','orders']);

export async function processTreeRequest<T>(action:string,data:Record<string,unknown>,provider:ClientProvider=defaultWorkflowClient):Promise<T> {
  return withSaveFeedback(action!=='get',async()=>{
  const client=await provider();
  const result=await client.rpc('la_process_tree_v175',{p_action:action,p_data:data});
  if(result.error) throw Error(['42501','40001','22023'].includes(result.error.code)?result.error.message:'Der Prozessbaum konnte nicht geladen oder gespeichert werden.');
  if(!result.data) throw Error('Es liegt keine Bestätigung für die Prozessstruktur vor.');
  if(action==='customer_save'&&typeof window!=='undefined')window.dispatchEvent(new Event('la-workflow-changed'));
  return result.data as T;
  });
}

export default function ProcessOutline({admin,onOpen}:{admin:boolean;onOpen:(id:string)=>void}) {
  const [saved,setSaved]=useState<Outline|null>(null),[nodes,setNodes]=useState<ProcessNode[]>([]),[selected,select]=useState('');
  const [name,setName]=useState(''),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(true),[reload,refresh]=useState(0);
  useEffect(()=>{
    let live=true;
    setBusy(true);setError('');
    processTreeRequest<Outline>('get',{}).then(data=>{if(live){setSaved(data);setNodes(data.nodes);select('');}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[reload]);
  const dirty=Boolean(saved)&&JSON.stringify(nodes)!==JSON.stringify(saved?.nodes);
  useEffect(()=>{markCustomerDraft('process-outline',dirty);return ()=>markCustomerDraft('process-outline',false);},[dirty]);
  function edit(next:ProcessNode[]){setNodes(next);setStatus('');}
  async function save(){
    if(!saved||busy)return;
    setBusy(true);setError('');
    try { const result=await processTreeRequest<Outline>('save',{nodes,revision:saved.revision});setSaved(result);setNodes(result.nodes);setStatus('Prozessübersicht gespeichert. Änderungen stehen in der Dokumentenlenkung zur Prüfung.'); }
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const node=nodes.find(n=>n.id===selected);
  return <section className="space-y-3">
    {saved&&<ProcessTree title="Prozessübersicht" nodes={nodes} selected={selected} onSelect={select} onChange={admin?edit:undefined} disabled={busy}/>}
    {!saved&&busy&&<p role="status">Prozessübersicht wird geladen …</p>}
    {admin&&saved&&<div className="flex flex-wrap items-end gap-2">
      <label className="field-label">Neuer Gliederungspunkt<Input value={name} maxLength={160} onChange={e=>setName(e.target.value)}/></label>
      <Button variant="outline" disabled={busy||!name.trim()||nodes.length>=150} onClick={()=>{const id='node-'+crypto.randomUUID();edit([...nodes,{id,title:name.trim()}]);select(id);setName('');}}>Hinzufügen</Button>
      <Button disabled={busy||!dirty} onClick={()=>void save()}>Baum speichern</Button>
    </div>}
    {admin&&node&&linked.has(node.id)&&<Button variant="outline" disabled={busy} onClick={()=>onOpen(node.id)}>{node.id==='orders'?'Bestellformular öffnen':'Prozessvorlage bearbeiten'}</Button>}
    {error&&<p role="alert">{error} <button type="button" className="underline" disabled={busy} onClick={()=>{if(!dirty||window.confirm('Lokale Änderungen verwerfen und den gespeicherten Baum laden?'))refresh(r=>r+1);}}>Neu laden</button></p>}
    {status&&<p role="status">{status}</p>}
    <Button type="button" variant="outline" onClick={()=>onOpen('documents')}>Dokumentenlenkung öffnen</Button>
  </section>;
}
