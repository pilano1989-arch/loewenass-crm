import {measureState,latestFiles} from './crm-customer-model.mjs';
export function measureFiles(files,stage,id){return latestFiles(files).filter(f=>f.step_id===stage&&f.measure_id===id);}
export function measureResolved(measure,step,files,stage){
 const state=measureState(step,measure.id);
 if(state.status==='na')return !!String(state.reason||'').trim();
 return state.status==='done'&&(!measure.document_required||measureFiles(files,stage,measure.id).some(f=>f.confirmed!==false));
}
export function measureGroups(checks,saved,files,stage){return {open:checks.filter(m=>!measureResolved(m,saved,files,stage)),completed:checks.filter(m=>measureResolved(m,saved,files,stage))};}
export function normalizedMeasureStep(step={}){return {...step,status:step.status||'open',checks:step.checks||{}};}
export function measureStepDirty(step,saved){return JSON.stringify(normalizedMeasureStep(step))!==JSON.stringify(normalizedMeasureStep(saved));}
