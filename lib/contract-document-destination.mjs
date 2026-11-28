// Resolve a notification link once. Polling must never reopen a closed sheet.
export function contractDocumentDestination(search,contracts,notices,noticesReady){
 const q=new URLSearchParams(search),id=q.get('contract');
 if(id)return contracts.some(c=>c.id===id)?{type:'contract',id}:{type:'missing'};
 if(q.get('generalDocuments')==='1')return {type:'general'};
 if(q.get('newDocuments')!=='1'||!noticesReady)return null;
 const target=notices[0]?.contract_id;
 return target&&contracts.some(c=>c.id===target)?{type:'contract',id:target}:{type:'general'};
}
export function consumeContractDocumentLink(url){
 const next=new URL(url);for(const key of ['contract','generalDocuments','newDocuments'])next.searchParams.delete(key);return next;
}
