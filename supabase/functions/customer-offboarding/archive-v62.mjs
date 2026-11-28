import {teamTemplate,teamStatic} from './backoffice-tone.mjs';
import {compatibleMail} from './mail-compat.mjs';
import {unzipSync,strFromU8} from 'fflate';
import {OffboardingError,check,sha,buildPackage,automaticSelection} from './package.mjs';
import {result,snapshot} from './data.mjs';
import {reportSections} from './report.mjs';
import {MAIL_FOOTER} from './mail-text.mjs';
export const ARCHIVE_BUCKET='loewenass-customer-archive';
// Versioned wording: never silently change the body of an existing SMTP claim.
export const LEGAL_GUIDE_V62=`Allgemeine Aufbewahrungsübersicht – geprüft am 15.10.2026
Diese Übersicht gilt unabhängig davon, welche Unterlagen in diesem Vorgang vorliegen. Sie ist keine Feststellung, dass jede Kategorie vorhanden oder jede Vorschrift auf unser Unternehmen anwendbar ist. Fristen beginnen nicht automatisch mit der App-Löschung.

• Handelsbücher, Inventare, Eröffnungsbilanzen, Jahresabschlüsse und zugehörige Organisationsunterlagen: regelmäßig 10 Jahre (§ 257 HGB, § 147 AO).
• Buchungsbelege, etwa Provisionsabrechnungen mit Belegfunktion: regelmäßig 8 Jahre (§ 257 HGB, § 147 AO); für bestimmte beaufsichtigte Institute und Versicherungsunternehmen weiterhin 10 Jahre. Versicherungsmakler sind nicht allein deshalb Versicherungsunternehmen.
• Eingangs- und Ausgangsrechnungen: 8 Jahre ab Ende des Ausstellungsjahres (§ 14b UStG).
• Empfangene und abgesandte Handels-/Geschäftsbriefe und sonstige steuerlich erhebliche Unterlagen: regelmäßig 6 Jahre (§ 257 HGB, § 147 AO). Nicht jede E-Mail oder Kundendatei ist automatisch ein Geschäftsbrief.
Bei HGB/AO beginnt die Frist grundsätzlich am Ende des gesetzlich maßgeblichen Jahres, z. B. letzte Eintragung, Aufstellung/Feststellung, Empfang/Versand oder Entstehung des Belegs. Steuerliche Ablaufhemmungen und weitergehende Pflichten beachten.
• Vorgeschriebene Finanzanlagen-Aufzeichnungen nach §§ 18a, 22 FinVermV: 10 Jahre ab Ende des Jahres des letzten aufzeichnungspflichtigen Vorgangs zum Auftrag (§ 23 FinVermV), soweit anwendbar.
• Geldwäscherechtliche Identifizierungs-, Sorgfalts- und Transaktionsnachweise: bei bestehender GwG-Pflicht grundsätzlich 5 Jahre; andere gesetzliche Pflichten bleiben unberührt. § 8 Abs. 4 GwG nennt die Vernichtung spätestens nach 10 Jahren. Beginn bei Geschäftsbeziehungen am Ende des Beendigungsjahres, sonst am Ende des Jahres der Feststellung der jeweiligen Angabe.
• Vorgeschriebene Aufzeichnungen der Immobiliardarlehensvermittlung: 5 Jahre ab Ende des Jahres des letzten aufzeichnungspflichtigen Vorgangs (§ 14 ImmVermV), soweit anwendbar.
• Besondere Aufzeichnungen zu Kundengeldern, Sicherheiten und gegebenenfalls Vergütungen von Versicherungsberatern: 5 Jahre ab Ende des Jahres des letzten aufzeichnungspflichtigen Vorgangs (§ 22 VersVermV), soweit anwendbar. Dies ist keine allgemeine Fünfjahresfrist für sämtliche Versicherungsakten.

Für gewöhnliche Stammdaten, Gesundheitsangaben, allgemeine Beratungsnotizen oder eine vollständige Kundenakte folgt daraus keine pauschale Einheitsfrist. Nicht mehr erforderliche Daten sind zu löschen. Konkrete Rechtsansprüche und laufende Verfahren sind gesondert zu prüfen; Verjährungsfristen sind keine automatische Aufbewahrungsfrist für jede Datei. Die Einjahresfrist des App-Eintrags ist eine interne Vorgabe und ersetzt weder eine frühere berechtigte Löschung noch längere gesetzliche Pflichten.
Bitte bestimmen Sie außerhalb der App für die tatsächlich erforderlichen Unterlagen Rechtsgrundlage, Fristbeginn, Enddatum und Ablageort. Nach Fristablauf und Wegfall weiterer Gründe löschen bzw. vernichten. Arbeitskopien, E-Mail-Anhänge, Papier und Sicherungen einbeziehen. Ein ZIP-Download allein garantiert keine revisionssichere oder steuerrechtlich ordnungsgemäße Archivierung.

Gesetzestexte:
https://www.gesetze-im-internet.de/hgb/__257.html
https://www.gesetze-im-internet.de/ao_1977/__147.html
https://www.gesetze-im-internet.de/ustg_1980/__14b.html
https://www.gesetze-im-internet.de/finvermv/__23.html
https://www.gesetze-im-internet.de/gwg_2017/__8.html
https://www.gesetze-im-internet.de/immvermv/__14.html
https://www.gesetze-im-internet.de/versvermv_2018/__22.html
https://www.baden-wuerttemberg.datenschutz.de/dein-recht-auf-loeschung/`;
const date=d=>String(d||'').slice(0,10).split('-').reverse().join('.');
export function archiveMail(n,team=true,clear=false,annual=false){
 const to=team?n.to_email:null,say=teamTemplate(to);
 check(n.stage==='handover','archive_erasure_not_enabled',503);
 const p=n.payload;check(p?.name&&p.policyVersion==='2026-10-15','archive_mail_payload_invalid',503);
 const name=p.name.replace(/[\r\n]/g,' ').slice(0,150),link='https://pillig-koeln.de/?page=archive&customer='+encodeURIComponent(p.customerId);
 const subject=`Gelöschter Kunde – ${name}`;
 const intro=say`Der App-Zugang von ${name} ist beendet. Dem Kunden wurden seine Unterlagen über einen eigenen geschützten Download bereitgestellt.\n\nBitte öffnen Sie die Einzelakte, laden Sie den vollständigen Ordner herunter und speichern Sie die rechtlich erforderlichen Unterlagen in der geschützten Backoffice-Ablage. Prüfen Sie Vollständigkeit und Lesbarkeit und bestätigen Sie die Ablage einmal in der App. Die Ablagebestätigung wird mit Name und Zeitpunkt dokumentiert. ${annual?'Nach bestätigter Ablage werden die produktive Kundenakte und App-Dokumente entfernt. Ein Jahr nach dem tatsächlichen Zugangsende werden auch Kundeneintrag, Anmeldekonto und kundenbezogene App-Nachweise automatisch gelöscht, sofern keine offene Löschsperre besteht. Technische Fehler werden nachbearbeitet. Die befristete Kundenausfertigung hat eine eigene Downloadfrist.':clear?'Mit „Ablage bestätigen und Kunden löschen“ werden die produktive Kundenakte und App-Dokumente entfernt. Kundeneintrag, Lösch- und Mandatsnachweise sowie die befristete Kundenausfertigung bleiben getrennt erhalten.':'Der technische Löschlauf ist noch nicht aktiviert; die App-Akte bleibt vorerst geschützt erhalten.'} Der vorgesehene Jahrestermin ist ${date(p.dueOn)}. Bitte prüfen Sie bereits jetzt, welche Daten früher gelöscht werden müssen.`;
 return {subject,text:say`Guten Tag,\n\n${intro}\n\nGeschützter Vorgang (Anmeldung als Admin/Backoffice erforderlich):\n${link}\n\n${teamStatic(to,LEGAL_GUIDE_V62)}\n\nMit freundlichen Grüßen\n${MAIL_FOOTER}`};
}
export async function archiveBytes(client,a){
 check(a.state==='ready'&&a.zip_hash,'archive_not_ready',409);
 const r=await client.storage.from(ARCHIVE_BUCKET).download(a.archive_id+'.zip');check(!r.error&&r.data,'package_unavailable',503);
 const bytes=new Uint8Array(await r.data.arrayBuffer());check(await sha(bytes)===a.zip_hash,'package_checksum_mismatch',503);return bytes;
}
export function archiveView(bytes){
 const zip=unzipSync(bytes),key=Object.keys(zip).find(k=>k.endsWith('/Technische_Daten/Daten.json'));check(key,'package_unavailable',503);
 const data=JSON.parse(strFromU8(zip[key]));
 return {sections:reportSections(data),documents:Object.keys(zip).filter(k=>k.includes('/Dokumente/')).map(k=>({id:k,name:k.split('/').pop(),kind:'Originaldokument',size:zip[k].length}))};
}
async function patch(client,a,values){const r=await result(client.from('la_deleted_customers_v61').update(values).eq('customer_id',a.customer_id).eq('lease_token',a.lease_token).select('customer_id'));check(r?.length===1,'archive_lease_invalid',409);}
export async function prepareArchive(client,a){
 const r=await result(client.from('la_deletion_requests_v17').select('id,customer_id,request_type,status').eq('id',a.request_id).single());check(r.status==='completed','archive_missing');
 const source=await snapshot(client,r,{archive:true,extended:true});
 const pack=await buildPackage(source,automaticSelection(source),async f=>{const d=await client.storage.from(f.bucket).download(f.path);check(!d.error&&d.data,'document_missing');return new Uint8Array(await d.data.arrayBuffer());},a.archived_at);
 check((await snapshot(client,r,{archive:true,extended:true})).hash===source.hash,'source_changed',409);
 const u=await client.storage.from(ARCHIVE_BUCKET).upload(a.archive_id+'.zip',pack.bytes,{contentType:'application/zip',upsert:true});check(!u.error,'package_upload_failed',503);
 const verify=await client.storage.from(ARCHIVE_BUCKET).download(a.archive_id+'.zip');check(!verify.error&&verify.data&&await sha(new Uint8Array(await verify.data.arrayBuffer()))===pack.hash,'package_checksum_mismatch',503);
 await patch(client,a,{state:'ready',zip_hash:pack.hash,zip_size:pack.bytes.length,files:source.files.map(f=>({bucket:f.bucket,path:f.path})),prepared_at:new Date().toISOString(),lease_until:null,lease_token:null,last_error:null});
}
export async function processArchive({client,mailer}){
 let prepared=0,cleared=0,purged=0,accepted=0,needsAttention=0;
 for(const action of ['prepare']){
  const jobs=await result(client.rpc('la_archive_claim_v62',{p_action:action}));
  for(const a of jobs){try{await prepareArchive(client,a);prepared++;}
   catch(e){needsAttention++;await patch(client,a,{last_error:e instanceof OffboardingError?e.code:'archive_processing_failed',lease_token:null,lease_until:null,retry_at:new Date(Date.now()+3600000).toISOString()});}}
 }
 await result(client.rpc('la_archive_tick_v62',{}));
 const notices=await result(client.rpc('la_archive_mail_claim_v62',{}));
 for(const n of notices){try{check(mailer?.configured(),'mail_not_configured',503);const id=await mailer.send(n.to_email,await compatibleMail(client,'archive-v62/'+n.id,n.to_email,archiveMail(n,true,true,true),archiveMail(n,true,true),archiveMail(n,false),archiveMail(n)),'archive-v62/'+n.id);const rows=await result(client.from('la_archive_mail_v62').update({state:'accepted',sent_at:new Date().toISOString(),message_id:id,lease_until:null,error_code:null}).eq('id',n.id).eq('lease_token',n.lease_token).select('id'));check(rows.length===1,'mail_result_uncertain',503);accepted++;}
  catch(e){needsAttention++;const code=e instanceof OffboardingError?e.code:'archive_mail_failed';await result(client.from('la_archive_mail_v62').update({state:['smtp_connection_failed','mail_provider_rejected'].includes(code)&&n.attempts<3?'pending':'blocked',error_code:code,lease_until:null}).eq('id',n.id).eq('lease_token',n.lease_token));}}
 return {prepared,cleared,purged,accepted,needsAttention};
}
