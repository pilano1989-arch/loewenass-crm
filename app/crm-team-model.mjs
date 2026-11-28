export const CAREER_LEVELS=[['FA','Finanzassistenz'],['FB','Fachberater'],['TL','Teamleiter'],['OL','Organisationsleiter'],['DL','Direktionsleiter'],['RL','Regionalleiter'],['VD','Vertriebsdirektor'],['VD+','Vertriebsdirektor plus'],['GM','General Manager']];
export const DEMO_TEAM=[
 {id:'v1',name:'Marie Hoffmann',lead:'alex',level:4},{id:'v2',name:'Lukas Schneider',lead:'alex',level:3},
 {id:'v3',name:'Anna Weber',lead:'v1',level:2},{id:'v4',name:'Tobias Fischer',lead:'v1',level:1},
 {id:'v5',name:'Julia Becker',lead:'v2',level:3},{id:'v6',name:'Daniel Wagner',lead:'v2',level:2},
 {id:'v7',name:'Sophie Neumann',lead:'v3',level:1},{id:'v8',name:'Benjamin Koch',lead:'v5',level:1},
];
export function ownTeam(members,viewer){
 const seen=new Set([viewer]),result=[];
 function visit(id){for(const member of members){if(member.lead===id&&!seen.has(member.id)){seen.add(member.id);result.push(member);visit(member.id);}}}
 visit(viewer);return result;
}
export function validTeam(members){
 const ids=new Set(['alex',...members.map(member=>member.id)]);
 if(ids.size!==members.length+1)return false;
 for(const member of members){if(!Number.isInteger(member.level)||member.level<1||member.level>9)return false;const seen=new Set([member.id]);let parent=member.lead;while(parent!=='alex'){if(!ids.has(parent)||seen.has(parent))return false;seen.add(parent);parent=members.find(candidate=>candidate.id===parent)?.lead;}}
 return true;
}
export function nameFor(members,id){return id==='alex'?'Alex Pillig':members.find(member=>member.id===id)?.name||'Nicht zugeordnet';}
export function labelFor(members,id){const member=members.find(candidate=>candidate.id===id);return member?`${member.name} · ${CAREER_LEVELS[member.level-1][0]}`:nameFor(members,id);}
export function visibleMessages(messages,viewer){return viewer==='alex'?messages:messages.filter(message=>message.targets.includes(viewer)||message.authorId===viewer);}
export function publishMessage(draft,members,viewer,id,now){
 const allowed=new Set(ownTeam(members,viewer).map(member=>member.id));
 const targets=[...new Set(draft.targets)].filter(target=>allowed.has(target));
 if(!targets.length||!draft.subject.trim()||!draft.body.trim())throw new Error('Nachricht und mindestens eine Person aus deinem Team wählen.');
 return {id,subject:draft.subject.trim().slice(0,160),body:draft.body.trim().slice(0,10000),targets,required:Boolean(draft.required),ack:[],authorId:viewer,author:nameFor(members,viewer),date:now,...(draft.forwardedFrom?{forwardedFrom:draft.forwardedFrom,originalAuthor:draft.originalAuthor,originalDate:draft.originalDate}:{})};
}
export function forwardDraft(message){return {subject:message.subject.startsWith('WG: ')?message.subject:'WG: '+message.subject,body:message.body,targets:[],required:message.required,forwardedFrom:message.id,originalAuthor:message.originalAuthor||message.author,originalDate:message.originalDate||message.date};}
export function seedTeam(){return {members:DEMO_TEAM.map(member=>({...member})),messages:[{id:'m1',subject:'Gemeinsam mit klaren Abläufen arbeiten',body:'Bitte verwendet die freigegebenen Vorlagen und bringt offene Fragen ins nächste Team-Meeting mit.',date:'2026-11-02T09:00:00.000Z',targets:DEMO_TEAM.map(member=>member.id),required:true,ack:['v1','v2'],authorId:'alex',author:'Geschäftsführung'},{id:'m2',subject:'Schulung und Austausch im November',body:'Sammelt eure fachlichen Fragen für unser gemeinsames Team-Meeting.',date:'2026-10-30T09:00:00.000Z',targets:DEMO_TEAM.map(member=>member.id),required:false,ack:[],authorId:'alex',author:'Geschäftsführung'}]};}
export function restoreTeam(value){
 const fallback=seedTeam();
 if(!value||!Array.isArray(value.members)||value.members.length!==DEMO_TEAM.length||!validTeam(value.members))return fallback;
 if(!DEMO_TEAM.every(member=>value.members.some(candidate=>candidate.id===member.id&&candidate.name===member.name)))return fallback;
 const messages=Array.isArray(value.messages)?value.messages.filter(message=>typeof message.id==='string'&&typeof message.subject==='string'&&typeof message.body==='string'&&typeof message.date==='string'&&Array.isArray(message.targets)&&message.targets.every(id=>DEMO_TEAM.some(member=>member.id===id))&&Array.isArray(message.ack)&&message.ack.every(id=>message.targets.includes(id))&&typeof message.author==='string'):fallback.messages;
 return {members:value.members,messages};
}
