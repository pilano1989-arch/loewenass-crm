"use client";
import {useRef,useState,type FormEvent} from 'react';
import {LoaderCircle,Save} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {adminRequest} from './admin-user-client';
import {staffEditSnapshot,staffEditChanges,type StaffEditValues} from './staff-edit-values';
export function StaffEditor({member,actorEmail,onClose,onSaved}:{member:StaffEditValues;actorEmail:string;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [draft,setDraft]=useState<StaffEditValues>(()=>staffEditSnapshot(member));
 const [confirmation,setConfirmation]=useState('');const [checked,setChecked]=useState(false);const [saving,setSaving]=useState(false);
 const retry=useRef<{signature:string;id:string}|null>(null);
 const protectedAccess=member.email==='info@loewenass.de'||member.email.toLowerCase()===actorEmail.toLowerCase();
 const emailChanged=draft.email.trim().toLowerCase()!==member.email;
 const hasChanges=JSON.stringify(staffEditChanges(draft))!==JSON.stringify(staffEditSnapshot(member));
 const set=<K extends keyof StaffEditValues>(key:K,value:StaffEditValues[K])=>setDraft(d=>({...d,[key]:value,...(key==='role'&&value==='advisor'?{is_customer_advisor:true}:{})}));
 async function save(event:FormEvent){
  event.preventDefault();if(saving||!hasChanges)return;
  if(emailChanged&&(!checked||confirmation.trim().toLowerCase()!==draft.email.trim().toLowerCase())){toast.error('Bitte die neue E-Mail-Adresse prüfen und bestätigen.');return;}
  const expected=staffEditSnapshot(member);
  const changes=staffEditChanges(draft);
  // A retry after an uncertain response reuses exactly the same operation.
  const signature=JSON.stringify(changes);if(retry.current?.signature!==signature)retry.current={signature,id:crypto.randomUUID()};
  setSaving(true);
  try{const result=await adminRequest('/api/admin/users/update-staff',{email:member.email,expected,changes,operationId:retry.current.id,emailConfirmed:!emailChanged||checked});
   if(!result.ok)throw new Error(result.error||'Die Änderung konnte nicht bestätigt werden.');
   toast.success('Mitarbeiterdaten gespeichert und im Betriebstagebuch dokumentiert.');await onSaved();onClose();
  }catch(error){toast.error(error instanceof Error?error.message:'Die Änderung konnte nicht bestätigt werden.');}finally{setSaving(false);}
 }
 return <Dialog open onOpenChange={open=>{if(!open&&!saving)onClose();}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
  <DialogHeader><DialogTitle>Mitarbeiter bearbeiten</DialogTitle><DialogDescription>Mitarbeiterzugang bearbeiten.</DialogDescription></DialogHeader>
  <form onSubmit={save} className="grid gap-4"><fieldset disabled={saving} className="grid gap-4">
   <label className="field-label">Name<Input value={draft.full_name||''} onChange={e=>set('full_name',e.target.value)} minLength={2} maxLength={200} required autoComplete="off" /></label>
   <label className="field-label">E-Mail-Adresse / Anmeldung<Input type="email" value={draft.email} onChange={e=>{set('email',e.target.value);setChecked(false);}} disabled={protectedAccess} maxLength={254} required autoComplete="off" /></label>
   {emailChanged&&<div className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><p>Neue Anmeldeadresse. Bestehende Sitzungen werden beendet.</p><label className="field-label">Neue E-Mail-Adresse wiederholen<Input type="email" value={confirmation} onChange={e=>setConfirmation(e.target.value)} required autoComplete="off" /></label><label className="flex items-start gap-2"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} className="mt-1" required />Adresse geprüft und Änderung mit dem Mitarbeiter abgestimmt.</label></div>}
   <label className="field-label">Mobilnummer<Input type="tel" value={draft.mobile||''} onChange={e=>set('mobile',e.target.value)} maxLength={60} autoComplete="off" /></label>
   <label className="field-label">Rolle<select className="form-select" value={draft.role} disabled={protectedAccess} onChange={e=>set('role',e.target.value as StaffEditValues['role'])}><option value="admin">Administrator</option><option value="backoffice">Backoffice</option><option value="advisor">Beratung – zugeordnete Chats</option></select></label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_active} disabled={protectedAccess} onChange={e=>set('is_active',e.target.checked)} />Zugang aktiv</label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_customer_advisor} disabled={draft.role==='advisor'} onChange={e=>set('is_customer_advisor',e.target.checked)} />Als Berater für Kundenzuordnungen auswählbar</label>
   {draft.role==='advisor'&&<p className="text-sm text-[#718195]">Gesperrte Zugänge sind nicht zuweisbar.</p>}
   {protectedAccess&&<p className="rounded-lg bg-[#f0f6f8] p-3 text-sm text-[#526b82]">Eigener Zugang und Hauptadmin hier geschützt.</p>}
   <p className="text-sm leading-5 text-[#718195]">Änderungen beenden bestehende Sitzungen.</p>
  </fieldset><DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Abbrechen</Button><Button type="submit" disabled={saving||!hasChanges||(emailChanged&&(!checked||confirmation.trim().toLowerCase()!==draft.email.trim().toLowerCase()))} className="bg-[#092e5d] hover:bg-[#16477c]">{saving?<LoaderCircle className="animate-spin"/>:<Save/>} Speichern</Button></DialogFooter></form>
 </DialogContent></Dialog>;
}
