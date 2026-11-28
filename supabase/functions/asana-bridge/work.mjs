const gid=v=>typeof v==='string'&&/^[0-9]{1,30}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const META_FIELDS='gid,workspace.gid,created_by.gid,assignee.gid,memberships.project.gid,memberships.section.gid';
const DETAIL_FIELDS=META_FIELDS+',name,notes,completed,due_on,due_at,assignee.name,modified_at';
export class WorkError extends Error{constructor(message,status=400){super(message);this.status=status;}}
const marker=t=>'LA-CRM-ANLIEGEN:'+t.id+':'+t.attempt_id;
export function linkedScope(task,ctx,project,link){
 return !!link&&link.state==='linked'&&link.task_gid===task?.gid&&link.creator_gid===task?.created_by?.gid&&link.project_gid===project?.project_gid&&task?.workspace?.gid===ctx.workspace_gid&&project?.active===true&&task.memberships?.some(m=>m.project?.gid===project.project_gid&&(!project.section_gid||m.section?.gid===project.section_gid));
}
const sameContext=(a,b)=>a.connected&&b.connected&&a.revision===b.revision&&a.role===b.role&&JSON.stringify(a.members)===JSON.stringify(b.members);
const requireConnection=ctx=>{if(!ctx.connected||!ctx.token)throw new WorkError('Asana ist noch nicht verbunden. Bitte die Verbindung unter Anbindungen einrichten.',409);};
async function fresh(ctx,rpc){const c=await rpc('context');if(!sameContext(ctx,c))throw new WorkError('Asana-Freigabe geändert. Bitte erneut laden.',409);return c;}
function projectFor(task,ctx,link,inScope){return ctx.projects.find(p=>p.active&&(inScope(task,ctx,p)||linkedScope(task,ctx,p,link)));}
function safeTask(t,p,link){return {gid:t.gid,name:t.name||'',notes:t.notes||'',completed:t.completed===true,due_on:t.due_on||null,due_at:t.due_at||null,assignee_name:t.assignee?.name||'',modified_at:t.modified_at||'',href:'https://app.asana.com/0/'+p.project_gid+'/'+t.gid,linked:!!link,can_edit:!link||link.can_edit===true};}
async function readTask(data,ctx,{rpc,asana},inScope){
 requireConnection(ctx);if(!gid(data.task_gid))throw new WorkError('Ungültige Asana-Aufgabe.');
 if(ctx.role==='advisor'&&!ctx.members.length)throw new WorkError('Dein Asana-Konto ist noch nicht freigegeben.',403);
 const link=await rpc('work_link',{task_gid:data.task_gid});
 const meta=await asana('tasks/'+data.task_gid+'?opt_fields='+META_FIELDS,ctx.token);
 const p=projectFor(meta,ctx,link,inScope);if(!p)throw new WorkError('Diese Aufgabe ist für dich nicht freigegeben.',403);
 const t=await asana('tasks/'+data.task_gid+'?opt_fields='+DETAIL_FIELDS,ctx.token);
 if(!projectFor(t,ctx,link,inScope))throw new WorkError('Die Aufgabenfreigabe wurde geändert.',403);
 await fresh(ctx,rpc);if(link)await rpc('work_link',{task_gid:data.task_gid});
 return {task:t,project:p,link};
}
export async function workAction(data,ctx,deps,inScope){
 const {rpc,asana}=deps;
 if(data.action==='request_get'){
  if(!uuid(data.message_id))throw new WorkError('Ungültiges Kundenanliegen.');
  const source=await rpc('work_source',{message_id:data.message_id});
  const people=ctx.people?.length?ctx.people:ctx.members.map(m=>({id:m.profile_id,name:m.name,email:m.email}));
  const projects=[];
  if(ctx.connected&&ctx.token)for(const p of ctx.projects.filter(p=>p.active)){
   const item=await asana('projects/'+p.project_gid+'?opt_fields=gid,name,workspace.gid',ctx.token);
   if(item.workspace?.gid!==ctx.workspace_gid)throw new WorkError('Zielprojekt nicht im freigegebenen Arbeitsbereich.',403);
   projects.push({area:p.area,project_gid:p.project_gid,section_gid:p.section_gid,name:item.name});
  }
  return {source,projects,people,connected:ctx.connected};
 }
 if(data.action==='task_get'){const {task,project,link}=await readTask(data,ctx,deps,inScope);return safeTask(task,project,link);}
 if(data.action==='request_create'){
  requireConnection(ctx);if(!uuid(data.message_id)||typeof data.title!=='string'||!data.title.trim()||data.title.length>240)throw new WorkError('Kundenanliegen und kurzen Aufgabentitel angeben.');
  if(ctx.role==='advisor'&&!ctx.members.length)throw new WorkError('Dein Asana-Konto ist noch nicht freigegeben.',403);
  const source=await rpc('work_source',{message_id:data.message_id});
  if(source.transfer)return {transfer:source.transfer,already_exists:true};
  const p=ctx.projects.find(p=>p.area===data.area&&p.active);if(!p)throw new WorkError('Freigegebenes Zielprojekt wählen.');
  const info=await asana('projects/'+p.project_gid+'?opt_fields=gid,workspace.gid',ctx.token);
  if(info.workspace?.gid!==ctx.workspace_gid)throw new WorkError('Das Projekt ist nicht freigegeben.',403);
  if(p.section_gid){const s=await asana('sections/'+p.section_gid+'?opt_fields=gid,project.gid',ctx.token);if(s.project?.gid!==p.project_gid)throw new WorkError('Zielabschnitt nicht bestätigt.',403);}
  const me=await asana('users/me?opt_fields=gid,workspaces.gid',ctx.token);
  if(!gid(me.gid)||!me.workspaces?.some(w=>w.gid===ctx.workspace_gid))throw new WorkError('Asana-Verbindungskonto nicht bestätigt.',403);
  await fresh(ctx,rpc);
  const t=await rpc('work_reserve',{message_id:data.message_id,area:p.area,title:data.title.trim(),owner_profile_id:data.owner_profile_id||null,creator_gid:me.gid,config_revision:ctx.revision});
  if(!t.send)return {transfer:t,already_exists:true};
  try{
   await fresh(ctx,rpc);
   const notes=['Kundenanliegen aus der Löwen Assurance Kunden-App','Kunde: '+source.customer_name,'CRM-Kunden-ID: '+source.customer_id,'Eingang: '+source.created_at,'',source.body,'',marker(t)].join('\n');
   const payload={name:t.title,notes,workspace:ctx.workspace_gid,...(t.section_gid?{memberships:[{project:t.project_gid,section:t.section_gid}]}:{projects:[t.project_gid]})};
   // No assignee or due date: the selected project's existing rules own them.
   const created=await asana('tasks?opt_fields='+META_FIELDS,ctx.token,false,{method:'POST',data:payload});
   if(!gid(created.gid)||created.created_by?.gid!==t.creator_gid||created.workspace?.gid!==ctx.workspace_gid||!created.memberships?.some(m=>m.project?.gid===t.project_gid))throw Error('Unconfirmed task result');
   const transfer=await rpc('work_finish',{message_id:t.message_id,attempt_id:t.attempt_id,task_gid:created.gid});
   return {transfer,already_exists:false};
  }catch{
   await rpc('work_uncertain',{message_id:t.message_id,attempt_id:t.attempt_id}).catch(()=>{});
   throw new WorkError('Übertragung nicht sicher bestätigt. Bitte das Anliegen neu laden und Asana prüfen. Es wird keine zweite Aufgabe automatisch angelegt.',409);
  }
 }
 if(data.action==='request_recover'){
  requireConnection(ctx);if(!uuid(data.message_id)||!gid(data.task_gid))throw new WorkError('Kundenanliegen und Asana-Aufgaben-ID angeben.');
  const source=await rpc('work_source',{message_id:data.message_id}),t=source.transfer;
  if(!t||!['sending','uncertain'].includes(t.state))throw new WorkError('Keine offene Übertragung zum Abgleichen.');
  const p=ctx.projects.find(p=>p.active&&p.area===t.area&&p.project_gid===t.project_gid);if(!p)throw new WorkError('Zielprojekt wurde geändert. Admin muss die Zuordnung prüfen.',409);
  const meta=await asana('tasks/'+data.task_gid+'?opt_fields='+META_FIELDS,ctx.token);
  const candidate={...t,task_gid:data.task_gid,state:'linked'};
  if(!linkedScope(meta,ctx,p,candidate))throw new WorkError('Diese Aufgabe passt nicht zur angefangenen Übertragung.',403);
  const task=await asana('tasks/'+data.task_gid+'?opt_fields='+META_FIELDS+',notes',ctx.token);
  if(!linkedScope(task,ctx,p,candidate)||!String(task.notes||'').includes(marker(t)))throw new WorkError('Der eindeutige CRM-Bezug fehlt. Aufgabe nicht verknüpft.',403);
  await fresh(ctx,rpc);return {transfer:await rpc('work_finish',{message_id:t.message_id,attempt_id:t.attempt_id,task_gid:task.gid}),already_exists:true};
 }
 if(data.action==='task_update'){
  if(!uuid(data.operation_id)||typeof data.expected_modified_at!=='string'||!data.patch||typeof data.patch!=='object'||Array.isArray(data.patch))throw new WorkError('Aufgabe neu laden und Änderungen prüfen.');
  const patch={};
  for(const k of Object.keys(data.patch).sort()){
   const v=data.patch[k];if(k==='name'&&typeof v==='string'&&v.trim().length>0&&v.length<=240)patch.name=v.trim();
   else if(k==='notes'&&typeof v==='string'&&v.length<=7000)patch.notes=v;
   else if(k==='completed'&&typeof v==='boolean')patch.completed=v;
   else if(k==='due_on'&&(v===null||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)))patch.due_on=v;
   else throw new WorkError('Unzulässige Aufgabenänderung.');
  }
  if(!Object.keys(patch).length)throw new WorkError('Keine Änderung ausgewählt.');
  const {task,project,link}=await readTask(data,ctx,deps,inScope);
  if(link&&link.can_edit!==true)throw new WorkError('Du hast nur Lesezugriff auf dieses Kundenanliegen.',403);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(patch)));const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  const gate=await rpc('work_edit_reserve',{task_gid:task.gid,operation_id:data.operation_id,patch_hash:hash,fields:Object.keys(patch),config_revision:ctx.revision});
  if(!gate.send){if(gate.state==='confirmed')return {confirmed:true,already_saved:true};throw new WorkError('Die vorherige Speicherung ist noch nicht bestätigt. Aufgabe neu laden und prüfen; keine automatische Wiederholung.',409);}
  try{
   if(!task.modified_at||task.modified_at!==data.expected_modified_at)throw new WorkError('Die Aufgabe wurde inzwischen in Asana geändert. Bitte neu laden und Änderungen erneut prüfen.',409);
   if('due_on' in patch&&task.due_at)throw new WorkError('Diese Aufgabe hat eine Fälligkeit mit Uhrzeit. Bitte diese Frist direkt in Asana ändern.',409);
   await fresh(ctx,rpc);
   const updated=await asana('tasks/'+task.gid+'?opt_fields='+DETAIL_FIELDS,ctx.token,false,{method:'PUT',data:patch});
   if(updated.gid!==task.gid)throw Error('Unconfirmed update');
   await rpc('work_edit_finish',{task_gid:task.gid,operation_id:data.operation_id,state:'confirmed'});
   return {confirmed:true,task:projectFor(updated,ctx,link,inScope)?safeTask(updated,project,link):null};
  }catch(error){
   await rpc('work_edit_finish',{task_gid:task.gid,operation_id:data.operation_id,state:'uncertain'}).catch(()=>{});
   if(error instanceof WorkError)throw error;
   throw new WorkError('Speicherung nicht sicher bestätigt. Aufgabe neu laden und in Asana prüfen, bevor du erneut speicherst.',409);
  }
 }
 return null;
}
