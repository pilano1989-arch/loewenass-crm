import {documentClassification} from '../lib/crm-document-catalog.mjs';
import {CRM_LINK_GROUPS} from '../lib/crm-links-config.mjs';
import {documentControls,documentControlMessages} from './document-controls.mjs';
import {CONSULTING_FINGERPRINTS} from '../server/consulting-control-manifest.mjs';
import {CONSULTING_CATALOG} from '../server/consulting-assets.mjs';
import {PARTNER_FORM_IDS,partnerFormFilename} from '../lib/crm-partner-forms.mjs';
import {partnerFormProfile} from './partner-form-profile.mjs';

const INTERNAL_ROLES = new Set(['admin', 'backoffice', 'advisor']);
const json = (data, status = 200) => Response.json(data, {
  status,
  headers: {'cache-control': 'private, no-store', vary: 'Authorization', 'x-content-type-options': 'nosniff'},
});

export async function crmLinksApi(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/crm/links') return null;
  if (request.method !== 'GET') return json({error: 'Methode nicht erlaubt.'}, 405);
  const access=await authorizeCrmInternal(request,env,fetcher);
  if(access instanceof Response)return access;
  const controls=await documentControls(request,env,fetcher);if(controls instanceof Response)return controls;
  let personalMessage='',personalProfile=null;if(access.role==='advisor'){const profile=await partnerFormProfile(request,env,fetcher);if(profile instanceof Response)personalMessage='Persönlichen Dokumentensatz zuerst im Onboarding erstellen lassen.';else personalProfile=profile;}
  return json({groups: CRM_LINK_GROUPS,documents:CONSULTING_CATALOG.map(d=>{const control=controls.find(c=>c.document_id===d.id);const classification=documentClassification(d.id);return {...d,filename:personalProfile&&PARTNER_FORM_IDS.includes(d.id)?partnerFormFilename(d.filename,personalProfile.broker_number):d.filename,documentCode:classification.code,categoryId:classification.categoryId,documentType:classification.type,version:control?.state==='approved'&&control.version?control.version:d.version,fingerprint:CONSULTING_FINGERPRINTS.find(f=>f.id===d.id)?.fingerprint,controlStatus:control?.state,controlMessage:personalMessage&&PARTNER_FORM_IDS.includes(d.id)?personalMessage:documentControlMessages[control?.state],available:control?.allowed&&!(personalMessage&&PARTNER_FORM_IDS.includes(d.id))};})});
}

export async function authorizeCrmInternal(request,env,fetcher=fetch){
  const url=new URL(request.url);
  const origin = request.headers.get('origin');
  if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') return json({error: 'Zugriff verweigert.'}, 403);
  const authorization = request.headers.get('authorization') || '';
  if (!/^Bearer [A-Za-z0-9._~-]{20,6000}$/.test(authorization)) return json({error: 'Bitte erneut anmelden.'}, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return json({error: 'Die Links können gerade nicht geladen werden.'}, 503);
  try {
    const base = env.SUPABASE_URL.replace(/\/$/, '');
    const options = {headers: {authorization, apikey: env.SUPABASE_PUBLISHABLE_KEY}, cache: 'no-store', signal: AbortSignal.timeout(10000)};
    // Verify the session at Auth, then read the current own profile under RLS.
    // User-editable JWT metadata never grants access to the internal directory.
    const auth = await fetcher(base + '/auth/v1/user', options);
    if (!auth.ok) return json({error: auth.status >= 500 ? 'Die Anmeldung konnte gerade nicht geprüft werden.' : 'Bitte erneut anmelden.'}, auth.status >= 500 ? 503 : 401);
    const user = await auth.json();
    if (typeof user.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user.id)) return json({error: 'Bitte erneut anmelden.'}, 401);
    const query = new URLSearchParams({select: 'id,role,is_active', id: 'eq.' + user.id, limit: '1'});
    const profileResponse = await fetcher(base + '/rest/v1/profiles?' + query, options);
    if (!profileResponse.ok) return json({error: 'Die Freigabe konnte gerade nicht geprüft werden.'}, 503);
    const rows = await profileResponse.json();
    const profile = Array.isArray(rows) ? rows[0] : null;
    if (!profile || profile.id !== user.id || profile.is_active !== true || !INTERNAL_ROLES.has(profile.role)) return json({error: 'Die Links sind für aktive interne Konten freigegeben.'}, 403);
    return profile;
  } catch {
    return json({error: 'Die Links konnten gerade nicht geladen werden. Bitte erneut versuchen.'}, 503);
  }
}
