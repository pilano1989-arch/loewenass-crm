import {check,sha} from './package.mjs';
export async function result(query){const {data,error}=await query;check(!error,'database_operation_failed',503);return data;}
export async function rows(client,table,columns,filter,value,order='id'){
 const out=[];for(let start=0;start<5000;start+=250){const page=await result(client.from(table).select(columns).eq(filter,value).order(order).range(start,start+249));out.push(...page);if(page.length<250)return out;}
 check(false,'too_many_records');
}
export async function recipients(client,customer){
 const auth=await client.auth.admin.getUserById(customer.id);check(!auth.error&&auth.data?.user?.email_confirmed_at,'verified_customer_email_required');
 const email=auth.data.user.email?.toLowerCase();check(email&&email===customer.email?.toLowerCase(),'customer_email_mismatch');
 const assignment=await result(client.from('la_customer_advisors_v28').select('advisor_email').eq('customer_id',customer.id).maybeSingle());
 let advisorEmail=assignment?.advisor_email;
 if(!advisorEmail&&customer.advisor_id){const p=await result(client.from('profiles').select('email,is_active').eq('id',customer.advisor_id).maybeSingle());if(p?.is_active)advisorEmail=p.email;}
 check(advisorEmail,'advisor_assignment_required');
 const advisor=await result(client.from('staff_access').select('email,is_active,is_customer_advisor').eq('email',advisorEmail.toLowerCase()).maybeSingle());
 check(advisor?.is_active&&advisor?.is_customer_advisor,'active_advisor_required');
 check(advisor.email.toLowerCase()!==email,'advisor_customer_email_conflict');
 return {customer:email,advisor:advisor.email.toLowerCase()};
}
export async function snapshot(client,request,{archive=false,extended=false}={}){
 const id=request.customer_id;
 const profile=await result(client.from('profiles').select('id,email,full_name,phone,role,advisor_id'+(extended?',created_at,referral_code':'')).eq('id',id).single());
 check(profile.role==='customer','customer_required');
 const data={profile:{full_name:profile.full_name,email:profile.email,phone:profile.phone,...(extended?{created_at:profile.created_at,referral_code:profile.referral_code}:{})},
  master:await rows(client,'la_customer_master_data_v25','first_name,last_name,street,house_number,postal_code,city,phone,mobile,iban,bic,bank_name,marital_status,employment_status,employer,occupation,goals,birth_date,birth_place,identity_document_type,identity_document_number','customer_id',id,'customer_id'),
  contracts:await rows(client,'contracts','id,category,provider,product_name,contract_number,status,start_date,end_date,payment_frequency,contribution_cents,notes,investment_kind,current_value_cents,total_contributions_cents,agreed_contribution_sum_cents,valuation_date','customer_id',id),
  investments:await rows(client,'investment_accounts','id,contract_id,title,status,tax_model,current_value_cents,total_contributions_cents,monthly_contribution_cents,contract_start_date,planned_payout_date,planned_payout_age,agreed_contribution_sum_cents,goal_type,goal_amount_cents,goal_target_date,last_valuation_date,product_details,valuation_mode'+(extended?',acquisition_cost_pct,acquisition_cost_months,contribution_admin_cost_pct,asset_admin_contractual_monthly_per_10000_cents,asset_admin_monthly_per_10000_cents,fund_cost_pct,effective_cost_pct,insurance_investment_exemption_pct,expected_return_pct,model_tax_rate_pct':''),'customer_id',id),
  mandates:await rows(client,'mandates','id,status,signed_at,revoked_at,signature_method,signed_pdf_path,document_sha256'+(extended?',customer_name_snapshot,customer_email_snapshot,street_snapshot,postal_code_snapshot,city_snapshot,confirms_maklerauftrag,confirms_maklervollmacht,confirms_datenschutz':''),'customer_id',id),
  chat:await rows(client,'la_chat_messages_v30','id,sender_role,sender_name,body,created_at','customer_id',id),allocations:[],snapshots:[]};
 for(const inv of data.investments){data.allocations.push(...await rows(client,'investment_allocations','investment_id,fund_id,allocation_pct','investment_id',inv.id,'fund_id'));data.snapshots.push(...await rows(client,'investment_snapshots','id,investment_id,value_date,value_cents,contributions_cents,note','investment_id',inv.id));}
 if(extended){
  data.referrals=await rows(client,'referrals','id,referred_first_name,status,became_customer_at,created_at','referrer_id',id);
  data.rewards=await rows(client,'referral_reward_claims','id,reward_level_id,status,earned_at,fulfilled_at','referrer_id',id);
 }
 data.payments=await result(client.rpc('la_offboarding_payments_v47',{p_customer_id:id}));
 const notes=(await rows(client,'la_consultation_notes_v32','id,note_date,title,note','customer_id',id)).map(x=>({...x,text:x.note}));
 const internal=await rows(client,'la_customer_notes_v28','note','customer_id',id,'customer_id');
 if(internal[0]?.note)notes.push({id:'internal',title:'Interner Kundenvermerk',text:internal[0].note,note_date:null});
 const docs=await rows(client,'contract_documents','id,contract_id,customer_id,display_name,file_name,storage_path,file_size_bytes','customer_id',id);
 const consultation=await rows(client,'la_consultation_note_files_v32','id,note_id,customer_id,display_name,file_name,storage_path,file_size_bytes','customer_id',id);
 const files=[...docs.map(d=>{check(data.contracts.some(c=>c.id===d.contract_id)&&d.storage_path===`${id}/${d.contract_id}/${d.id}.pdf`,'document_ownership_mismatch');return {id:'contract:'+d.id,name:d.display_name||d.file_name,bucket:'loewenass-contract-documents',path:d.storage_path,size:d.file_size_bytes,kind:'Vertragsdokument'};}),
 ...consultation.map(d=>{check(notes.some(n=>n.id===d.note_id)&&d.storage_path===`${id}/${d.note_id}/${d.id}.pdf`,'document_ownership_mismatch');return {id:'note:'+d.id,name:d.display_name||d.file_name,bucket:'loewenass-consultation-files',path:d.storage_path,size:d.file_size_bytes,kind:'Beratungsdokument'};}),
 ...data.mandates.filter(m=>m.signed_pdf_path).map(m=>({id:'mandate:'+m.id,name:'Maklermandat_'+m.id+'.pdf',bucket:'loewenass-mandates',path:m.signed_pdf_path,expectedHash:m.document_sha256,kind:'Unterzeichnetes Mandat'}))];
 // Never accept a storage path from the browser. The signed mandate path is read
 // from this customer's immutable mandate row; preserve its original bytes.
 const workflows=await result(client.rpc('la_workflow_export_v91',{p_customer_id:id}));
 check(workflows&&Array.isArray(workflows.cases)&&Array.isArray(workflows.files),'workflow_export_incomplete',503);
 if(Array.isArray(workflows.relatives)&&workflows.relatives.length)data.relatives=workflows.relatives;
 if(Array.isArray(workflows.employees)&&workflows.employees.length)data.employees=workflows.employees;
 if(workflows.contact_type==='company')data.profile.contact_type='company';
 if(workflows.cases.length){data.workflows=workflows.cases;data.workflow_ratings=workflows.ratings||[];
  for(const c of workflows.cases)notes.push({id:'workflow:'+c.id,title:'Kundenprozess · '+c.title,note_date:c.updated_at,text:(c.template?.steps||[]).map(s=>{const entry=c.steps?.[s.id]||{};return [s.title,'Status: '+(entry.status||'offen'),entry.outcome&&'Kontaktergebnis: '+entry.outcome,entry.reason_code&&'Grund: '+entry.reason_code,entry.notes,entry.reason&&'Begründung: '+entry.reason].filter(Boolean).join('\n');}).join('\n\n')});
 }
 for(const f of workflows.files){check(workflows.cases.some(c=>c.id===f.case_id)&&f.path===`cases/${f.case_id}/${f.id}.pdf`,'document_ownership_mismatch');files.push({id:'workflow:'+f.id,name:f.title||f.filename,bucket:'loewenass-workflow-files',path:f.path,size:f.size,kind:'Kundenprozess-Unterlage'});}
 for(const d of workflows.customer_app_documents||[]){
  const ext=({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[d.mime_type];
  check(ext&&d.customer_id===id&&d.storage_path===`${id}/app/${d.id}.${ext}`,'document_ownership_mismatch');
  files.push({id:'customer-app:'+d.id,name:d.title,bucket:'loewenass-contract-documents',path:d.storage_path,size:d.size,mimeType:d.mime_type,kind:'Kunden-App-Dokument'});
 }
 data.mandates=data.mandates.map(({signed_pdf_path,...rest})=>rest);
 if(!archive)check(files.length<=200,'too_many_documents');
 const to=archive?{customer:profile.email,advisor:null}:await recipients(client,profile);
 const source={data,notes,files,request:{id:request.id,request_type:request.request_type},to};
 return {...source,hash:await sha(JSON.stringify(source))};
}
