import {workAction,WorkError,linkedScope} from './work.mjs';
export const AREAS={applications:'Anträge',amendments:'Nachträge',processing:'Bearbeitungen',cancellations:'Kündigungen',claims:'Schadenfälle'};
const gid=v=>typeof v==='string'&&/^[0-9]{1,30}$/.test(v);
const safeContext=c=>({role:c.role,connected:c.connected,revision:c.revision,projects:c.projects,members:c.role==='admin'?c.members:[],people:c.role==='admin'?c.people:[]});
export function inScope(task,context,project){
 if(!task||!gid(task.gid)||task.workspace?.gid!==context.workspace_gid||!project?.active)return false;
 if(!task.memberships?.some(m=>m.project?.gid===project.project_gid&&(!project.section_gid||m.section?.gid===project.section_gid)))return false;
 const ids=new Set(context.members.map(m=>m.gid));
 return ids.has(task.created_by?.gid)||ids.has(task.assignee?.gid);
}
class BridgeError extends Error{constructor(message,status=400){super(message);this.status=status;}}
export async function bridgeAction(body,{rpc,asana}){
 const data=body&&typeof body==='object'&&!Array.isArray(body)?body:{};
 let context=await rpc('context');
 if(data.action==='status')return safeContext(context);
 if(['connect','member_save','member_remove','project_save','disconnect'].includes(data.action)){
  if(context.role!=='admin')throw new BridgeError('Asana-Einstellungen ändert nur der Admin.',403);
  if(data.action==='disconnect')return safeContext(await rpc('disconnect'));
  if(data.action==='member_remove')return safeContext(await rpc('member_remove',{profile_id:data.profile_id}));
  const token=data.action==='connect'?data.token:context.token;
  if(typeof token!=='string'||!/^[\x21-\x7e]{20,2000}$/.test(token))throw new BridgeError('Bitte einen gültigen Asana-Zugriffstoken eingeben.');
  if(data.action==='project_save'){
   if(!Object.hasOwn(AREAS,data.area)||!gid(data.project_gid)||(data.section_gid&&!gid(data.section_gid))||typeof data.active!=='boolean')throw new BridgeError('Arbeitsbereich und Projekt prüfen.');
   const project=await asana('projects/'+data.project_gid+'?opt_fields=gid,workspace.gid',token);
   if(project.workspace?.gid!==context.workspace_gid)throw new BridgeError('Das Projekt gehört nicht zum freigegebenen Asana-Arbeitsbereich.',403);
   if(data.section_gid){const section=await asana('sections/'+data.section_gid+'?opt_fields=gid,project.gid',token);if(section.project?.gid!==data.project_gid)throw new BridgeError('Der Abschnitt gehört nicht zum gewählten Projekt.');}
   return safeContext(await rpc('project_save',{area:data.area,project_gid:data.project_gid,section_gid:data.section_gid||null,active:data.active}));
  }
  if(data.action==='member_save'&&(!context.people.some(p=>p.id===data.profile_id)||typeof data.email!=='string'||!/^\S+@\S+\.\S+$/.test(data.email)||data.email.length>254))throw new BridgeError('Aktiven Vertriebspartner oder Admin und dessen Asana-E-Mail-Adresse wählen.');
  const user=await asana('users/'+(data.action==='connect'?'me':encodeURIComponent(data.email.trim()))+'?opt_fields=gid,name,email,workspaces.gid',token);
  if(!gid(user.gid)||!user.email||!user.workspaces?.some(w=>w.gid===context.workspace_gid)||(data.action==='member_save'&&user.email.toLowerCase()!==data.email.trim().toLowerCase()))throw new BridgeError('Die Asana-Identität konnte für diesen Arbeitsbereich nicht eindeutig bestätigt werden.',403);
  return safeContext(await rpc(data.action,{profile_id:data.profile_id,gid:user.gid,email:user.email,name:user.name,workspace_gid:context.workspace_gid,...(data.action==='connect'?{token}:{})}));
 }
 const work=await workAction(data,context,{rpc,asana},inScope);if(work!==null)return work;
 if(data.action!=='tasks'||!Object.hasOwn(AREAS,data.area))throw new BridgeError('Unbekannter Asana-Bereich.');
 if(!context.connected||!context.token)throw new BridgeError('Asana ist noch nicht verbunden. Der Admin kann die Verbindung hier einrichten.',409);
 const project=context.projects.find(p=>p.area===data.area&&p.active);
 if(!project||!context.members.length)return {items:[],next_offset:null,checked_at:new Date().toISOString(),area:data.area};
 if(data.offset!=null&&(typeof data.offset!=='string'||data.offset.length>1000||/[\x00-\x20]/.test(data.offset)))throw new BridgeError('Bitte die Vorgangsliste erneut öffnen.');
 const fields='gid,workspace.gid,created_by.gid,assignee.gid,memberships.project.gid,memberships.section.gid';
 const query=new URLSearchParams({limit:'20',opt_fields:fields,...(data.offset?{offset:data.offset}:{})});
 // Read only identity/scope metadata for shared-project candidates. No titles,
 // descriptions, comments or documents of ineligible tasks are requested.
 const page=await asana('projects/'+project.project_gid+'/tasks?'+query,context.token,true);
 if(!Array.isArray(page.data))throw new BridgeError('Asana hat keine gültige Vorgangsliste geliefert.',502);
 const links=context.role==='advisor'?await rpc('work_links',{task_gids:page.data.map(t=>t.gid)}):[];
 if(!Array.isArray(links))throw new BridgeError('Kundenberechtigung konnte nicht geprüft werden.',503);
 const permitted=t=>inScope(t,context,project)||linkedScope(t,context,project,links.find(l=>l.task_gid===t.gid));
 const candidates=page.data.filter(permitted);
 const details=[];
 for(let i=0;i<candidates.length;i+=4){
  const group=await Promise.all(candidates.slice(i,i+4).map(async t=>{
   const detail=await asana('tasks/'+t.gid+'?opt_fields='+fields+',name,completed,due_on,due_at,assignee.name',context.token);
   // Assignment, membership and creator are rechecked after the detail read.
   if(!permitted(detail))return null;
   return {gid:detail.gid,name:String(detail.name||'Vorgang').slice(0,500),completed:detail.completed===true,due_on:detail.due_on||null,due_at:detail.due_at||null,assignee_name:detail.assignee?.name||'',href:'https://app.asana.com/0/'+project.project_gid+'/'+detail.gid};
  }));details.push(...group.filter(Boolean));
 }
 const fresh=await rpc('context');
 if(fresh.revision!==context.revision||fresh.role!==context.role||JSON.stringify(fresh.members)!==JSON.stringify(context.members)||!fresh.connected)throw new BridgeError('Die Asana-Freigabe wurde geändert. Bitte erneut laden.',409);
 if(links.length){const current=await rpc('work_links',{task_gids:links.map(l=>l.task_gid)});if(!Array.isArray(current)||links.some(l=>!current.some(c=>c.task_gid===l.task_gid)))throw new BridgeError('Kundenberechtigung geändert. Bitte erneut laden.',409);}
 return {items:details,next_offset:typeof page.next_page?.offset==='string'?page.next_page.offset:null,checked_at:new Date().toISOString(),area:data.area};
}
export function bridgeError(error){const known=error instanceof BridgeError||error instanceof WorkError;return {status:known?error.status:503,error:known?error.message:'Asana konnte nicht sicher geladen werden. Bitte Verbindung und Freigabe prüfen.'};}
