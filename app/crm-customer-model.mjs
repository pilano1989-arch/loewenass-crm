export const measureStatuses=[['open','Offen'],['working','In Bearbeitung'],['waiting','Wartet auf Rückmeldung'],['done','Erledigt'],['na','Nicht erforderlich']];
export function documentFor(step,id){return ({'qualify:c1':'vertragsbestandsaufnahme','strategy:c2':'beduerfnispyramide','strategy:c3':'maklerunterlagen','preparation:c2':'core-satellite','concept:c1':'core-satellite','completion:c3':'antragserfassung'})[step+':'+id]||'';}
export function measureState(step,id){return step?.measures?.[id]||{status:step?.checks?.[id]?'done':'open',reason:''};}
export function latestFiles(files){const old=new Set(files.filter(f=>f.confirmed!==false).map(f=>f.supersedes_id).filter(Boolean));return files.filter(f=>!old.has(f.id));}
