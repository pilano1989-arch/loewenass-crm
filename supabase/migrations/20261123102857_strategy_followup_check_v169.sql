-- P09-D02: replace the unmarked strategy c3 with a concrete follow-up appointment.
-- Preserve completed/waived work, existing answers, custom labels, document links and other processes.
WITH target AS (
 SELECT w.id,(s.ord-1)::text AS si,(ch.ord-1)::text AS ci
 FROM private.la_workflow_settings_v91 w
 CROSS JOIN LATERAL jsonb_array_elements(w.templates->'customer'->'steps') WITH ORDINALITY s(value,ord)
 CROSS JOIN LATERAL jsonb_array_elements(s.value->'checks') WITH ORDINALITY ch(value,ord)
 WHERE s.value->>'id'='strategy' AND ch.value->>'id'='c3'
 AND ch.value->>'label'='Auftrag und nächste Schritte vereinbart'
)
UPDATE private.la_workflow_settings_v91 w
SET templates=jsonb_set(jsonb_set(w.templates,ARRAY['customer','steps',t.si,'checks',t.ci,'label'],'"Folgetermin vereinbart"'::jsonb),'{customer,version}',to_jsonb(w.revision+1)),
 revision=w.revision+1,updated_at=now()
FROM target t WHERE w.id=t.id;

WITH target AS (
 SELECT c.id,(s.ord-1)::text AS si,(ch.ord-1)::text AS ci
 FROM private.la_workflow_cases_v91 c
 CROSS JOIN LATERAL jsonb_array_elements(c.template->'steps') WITH ORDINALITY s(value,ord)
 CROSS JOIN LATERAL jsonb_array_elements(s.value->'checks') WITH ORDINALITY ch(value,ord)
 WHERE c.kind='customer' AND c.case_type='consultation' AND c.lifecycle<>'closed'
 AND coalesce(c.steps->'strategy'->>'status','open') NOT IN('done','na')
 AND nullif(c.steps->'strategy'->>'completed_at','') IS NULL
 AND coalesce(c.steps->'strategy'->'checks'->>'c3','false')='false'
 AND coalesce(c.steps->'strategy'->'measures'->'c3'->>'status','open') NOT IN('done','na')
 AND s.value->>'id'='strategy' AND ch.value->>'id'='c3'
 AND ch.value->>'label'='Auftrag und nächste Schritte vereinbart'
)
UPDATE private.la_workflow_cases_v91 c
SET template=jsonb_set(jsonb_set(c.template,ARRAY['steps',t.si,'checks',t.ci,'label'],'"Folgetermin vereinbart"'::jsonb),'{version}',to_jsonb(coalesce((c.template->>'version')::integer,1)+1)),
 revision=c.revision+1,updated_at=now()
FROM target t WHERE c.id=t.id;
