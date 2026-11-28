'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, GripVertical, Network } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { arrangeTree, moveTree } from '@/lib/process-tree.mjs';

export type ProcessNode = { id: string; title: string; tree_parent?: string };
type Place = 'before' | 'inside' | 'after';
type Props<T extends ProcessNode> = {
  title: string;
  nodes: T[];
  onChange?: (nodes: T[]) => void;
  selected?: string;
  onSelect?: (id: string) => void;
  disabled?: boolean;
};
const places: Record<Place, string> = { before: 'Davor', inside: 'Als Unterpunkt', after: 'Danach' };

export default function ProcessTree<T extends ProcessNode>({title,nodes,onChange,selected,onSelect,disabled=false}:Props<T>) {
  const [choice,setChoice] = useState('');
  const [closed,setClosed] = useState<Set<string>>(new Set());
  const [drag,setDrag] = useState('');
  const [drop,setDrop] = useState<{id:string;place:Place}|null>(null);
  const [target,setTarget] = useState('');
  const [position,setPosition] = useState<Place>('inside');
  const [message,setMessage] = useState('');
  const active = selected ?? choice;
  const chosen = nodes.find(n=>n.id===active);
  const editable = Boolean(onChange) && !disabled;
  function select(id:string) {
    setChoice(id); onSelect?.(id); setTarget(''); setPosition('inside');
  }
  function move(source:string,id:string,place:Place) {
    if (!editable) return;
    const next = moveTree(nodes,source,id,place);
    if (next===nodes) return;
    onChange?.(next);
    if (id && place==='inside') setClosed(prev=>{const copy=new Set(prev);copy.delete(id);return copy;});
    select(source);
    setMessage('„'+nodes.find(n=>n.id===source)?.title+'“ verschoben.');
  }
  function branch(parent:string):React.ReactNode {
    const list = nodes.filter(n=>(n.tree_parent??'')===parent);
    if (!list.length) return null;
    return <ul aria-label={parent?undefined:title}>{list.map(n=>{
      const children = nodes.some(child=>child.tree_parent===n.id);
      const isClosed = closed.has(n.id);
      return <li key={n.id}>
        <div className="tree-node" data-selected={active===n.id||undefined} data-drop={drop?.id===n.id?drop.place:undefined}
          onDragOver={e=>{
            if (!drag || moveTree(nodes,drag,n.id,'inside')===nodes) return;
            e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect='move';
            const box=e.currentTarget.getBoundingClientRect(), y=(e.clientY-box.top)/box.height;
            setDrop({id:n.id,place:y<.26?'before':y>.74?'after':'inside'});
          }} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDrop(null);}}
          onDrop={e=>{e.preventDefault();e.stopPropagation();if(drop?.id===n.id)move(drag,n.id,drop.place);setDrag('');setDrop(null);}}>
          {children?<button type="button" className="tree-disclosure" aria-label={n.title+(isClosed?' aufklappen':' zuklappen')} aria-expanded={!isClosed} onClick={()=>setClosed(prev=>{const copy=new Set(prev);if(isClosed)copy.delete(n.id);else copy.add(n.id);return copy;})}>{isClosed?<ChevronRight/>:<ChevronDown/>}</button>:<span className="tree-leaf" aria-hidden="true"/>}
          <button type="button" className="tree-name" aria-pressed={active===n.id} onClick={()=>select(n.id)}>{n.title}</button>
          {editable&&<span className="tree-grip" aria-hidden="true" draggable onDragStart={e=>{select(n.id);setDrag(n.id);e.dataTransfer.setData('text/plain',n.id);e.dataTransfer.effectAllowed='move';}} onDragEnd={()=>{setDrag('');setDrop(null);}}><GripVertical/></span>}
        </div>{children&&!isClosed&&branch(n.id)}</li>;
    })}</ul>;
  }
  const targets = chosen ? arrangeTree(nodes).filter(({node})=>moveTree(nodes,chosen.id,node.id,'inside')!==nodes) : [];
  return <section className="process-tree">
    <h3><Network aria-hidden="true"/>{title}</h3>
    {onChange&&<p className="tree-help">Am Griff ziehen oder einen Eintrag auswählen und sein Ziel festlegen.</p>}
    <div className="tree-branches">{branch('')}</div>
    {editable&&drag&&<div className="tree-root-target" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(drag,'','inside');setDrag('');setDrop(null);}}>Auf oberste Ebene verschieben</div>}
    {onChange&&chosen&&<fieldset className="tree-controls" disabled={disabled}><legend>„{chosen.title}“ verschieben</legend>
      <label>Ziel<select className="form-select" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Oberste Ebene</option>{targets.map(({node,depth})=><option key={node.id} value={node.id}>{'· '.repeat(depth)}{node.title}</option>)}</select></label>
      {target&&<label>Position<select className="form-select" value={position} onChange={e=>setPosition(e.target.value as Place)}>{Object.entries(places).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}
      <Button type="button" variant="outline" size="sm" onClick={()=>move(chosen.id,target,target?position:'inside')}>Verschieben</Button>
    </fieldset>}
    <span role="status" className="sr-only">{message}</span>
  </section>;
}
