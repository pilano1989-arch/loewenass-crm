// Document areas are independent of the full customer pipeline. Source IDs stay stable.
export const DOCUMENT_TYPES={FO:'Formular',IB:'Informationsblatt',PR:'Präsentation',UP:'Unterlagenpaket',DO:'Dokument',SKR:'Skript',FL:'Flyer'};
export const DOCUMENT_CATEGORIES=[
 {id:'AK',title:'Kundenakquise',empty:'Noch keine Akquiseunterlagen hinterlegt. PDFs und PowerPoint-Präsentationen (.pptx) können als zentrale Dokumentenfassung hinterlegt werden.',planned:''},
 {id:'01',title:'Strategiegespräch',empty:'Noch keine Dokumente hochgeladen.',planned:''},
 {id:'02',title:'Ausarbeitung',empty:'Noch keine Dokumente hochgeladen.',planned:'Eine weitere PDF ist vorgesehen · noch nicht hochgeladen.'},
 {id:'03',title:'Konzeptgespräch',empty:'Noch keine Dokumente hochgeladen.',planned:'Weitere PDFs sind vorgesehen · noch nicht hochgeladen.'},
 {id:'04',title:'Laufende Betreuung',empty:'Noch keine Dokumente hochgeladen.',planned:''},
 {id:'SO',title:'Sonstige',empty:'Noch keine sonstigen Unternehmensunterlagen hinterlegt.',planned:''},
];
const definitions=[
 ['vertragsbestandsaufnahme','02','FO','Vertragsbestandsaufnahme'],
 ['beduerfnispyramide','02','FO','Beduerfnispyramide_finanzielle_Sicherheit'],
 ['core-satellite','02','IB','Anlagestrategie_Core-Satellite'],
 ['maklerunterlagen','03','UP','Maklerunterlagen_komplett'],
 ['antragserfassung','03','FO','Antragserfassungsbogen'],
 ['beitragserhoehung','04','FO','Beitragserhoehung'],
 ['beitragsreduzierung','04','FO','Beitragsreduzierung'],
 ['einmalzahlung','04','FO','Einmalzahlung'],
 ['kapitalentnahme','04','FO','Kapitalentnahme'],
];
export function documentClassification(documentId){
 const id=typeof documentId==='string'?documentId:'',known=definitions.find(d=>d[0]===id);
 if(known)return {code:known[1]+'-'+known[2]+'_'+known[3],categoryId:known[1],type:known[2],integrated:true,order:definitions.indexOf(known)};
 const match=/^(AK|SO|0[1-4])-([A-Z]{2,3})_/.exec(id);
 return {code:id,categoryId:match?.[1]||'',type:match?.[2]||'',integrated:false,order:100};
}
export function documentCategoryCode(documentId,categoryId){
 const current=documentClassification(documentId);if(current.integrated)return documentId;
 if(!DOCUMENT_CATEGORIES.some(c=>c.id===categoryId))return documentId.replace(/^(AK|SO|0[1-4])-[A-Z]{2,3}_/,'');
 const name=documentId.replace(/^(AK|SO|0[1-4])-[A-Z]{2,3}_/,'');
 return categoryId+'-'+(current.type||'FO')+'_'+name;
}
export function documentTypeCode(documentId,type){
 const current=documentClassification(documentId);
 if(current.integrated||!current.categoryId||!Object.hasOwn(DOCUMENT_TYPES,type))return documentId;
 return current.categoryId+'-'+type+'_'+documentId.replace(/^(AK|SO|0[1-4])-[A-Z]{2,3}_/,'');
}
export function isDocumentCodeComplete(documentId){return typeof documentId==='string'&&documentId.length<=100&&/^(AK|SO|0[1-4])-[A-Z]{2,3}_[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(documentId);}
export function sourceIdForDocumentCode(code){return definitions.find(d=>documentClassification(d[0]).code===code)?.[0]||null;}
export function documentRegisterGroups(sources,rows){
 const ids=[...new Set([...sources.map(s=>s.id),...rows.map(r=>r.document_id)])];
 const items=ids.map(id=>{const source=sources.find(s=>s.id===id),versions=rows.filter(r=>r.document_id===id);return {id,source,versions,title:source?.title||versions[0]?.title||id,...documentClassification(id)};});
 items.sort((a,b)=>a.order-b.order||a.code.localeCompare(b.code,'de',{numeric:true}));
 return {categories:DOCUMENT_CATEGORIES.map(c=>({...c,items:items.filter(i=>i.categoryId===c.id)})),other:items.filter(i=>!i.categoryId)};
}
