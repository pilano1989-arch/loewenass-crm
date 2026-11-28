import {measureState} from './crm-customer-model.mjs';
import {measureResolved} from './crm-measures-model.mjs';
export function derivedStepStatus(c,step,definition,stage,rating,files){
 if(step.status==='na')return 'na';
 if(c.kind!=='customer')return step.status||'open';
 const checks=definition?.checks||[],states=checks.map(m=>measureState(step,m.id));
 const complete=checks.length>0&&states.every(s=>s.status==='done'||(s.status==='na'&&String(s.reason||'').trim()))&&(!files||checks.every(m=>measureResolved(m,step,files,stage)));
 if(c.case_type==='consultation'&&stage==='qualify'){
  if(['no_appointment','reschedule'].includes(step.outcome)&&String(step.reason_code||'').trim()&&String(step.notes||'').trim()&&(step.outcome!=='reschedule'||c.due_at))return 'done';
  if(step.outcome!=='appointment'||!step.appointment_at)return states.some(s=>s.status!=='open')||step.outcome?'working':'open';
 }
 if(c.case_type==='consultation'&&stage==='feedback'&&!rating)return 'working';
 if(c.case_type==='consultation'&&stage==='care'&&(!c.due_at||!String(c.next_action||'').trim()))return 'working';
 return complete?'done':states.some(s=>s.status!=='open')||String(step.notes||'').trim()?'working':'open';
}
