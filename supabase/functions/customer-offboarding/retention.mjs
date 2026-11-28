import {processAnnualPurge} from './annual-purge-v68.mjs';
import {processArchiveClear} from './archive-clear-v67.mjs';
import {teamTemplate,teamStatic} from './backoffice-tone.mjs';
import {compatibleMail} from './mail-compat.mjs';
import {processArchive} from './archive-v62.mjs';
import {OffboardingError,check} from './package.mjs';
import {result} from './data.mjs';
import {MAIL_FOOTER} from './mail-text.mjs';
// Freeze this version's wording for pending SMTP claims when future templates change.
export function retentionMail(n,team=true,annual=true){
 const to=team?n.to_email:null,say=teamTemplate(to);
 if(n.template_version===61)return appArchiveMail(n,team,annual);
 check(n.template_version===59,'retention_template_unknown',503);
 const s=n.snapshot;const link=`https://pillig-koeln.de/?page=deletions&request=${encodeURIComponent(s.requestId)}&retention=${encodeURIComponent(n.task_id)}`;
 const archive=n.stage==='archive'||n.stage==='archive-expiry';
 const reason=archive?'Bitte prüfen Sie die zur Aufbewahrung erforderlichen Daten und Dokumente, laden Sie das freigegebene Paket in der geschützten App herunter und speichern Sie nur die weiterhin erforderlichen Unterlagen auf dem vorgesehenen Unternehmensserver. Bestätigen Sie anschließend Ablageort und Prüfung in der App.':`Die Wiedervorlage zum ${s.dueOn.split('-').reverse().join('.')} steht an oder ist bereits fällig. ${s.kind==='delete'?'Bitte prüfen Sie vor der Löschung erneut, ob ein Aufbewahrungsgrund oder eine Löschsperre besteht. Löschen Sie die fälligen Daten und Dokumente an allen erfassten Ablageorten und dokumentieren Sie anschließend die Durchführung.':'Bitte prüfen Sie die Aufbewahrung und legen Sie den nächsten fachlich begründeten Schritt fest. Dieser Prüftermin ist kein automatischer Löschauftrag.'}`;
 return {subject:archive?'LöwenAss: Serverablage prüfen und bestätigen':'LöwenAss: Wiedervorlage zur Aufbewahrung / Löschung',text:say`Guten Tag,\n\n${teamStatic(to,reason)}\n\nÖffnen Sie den Vorgang nach Anmeldung als Backoffice oder Admin:\n${link}\n\n${s.expiresAt?'Das bereitgestellte Unterlagenpaket hat eine eigene Downloadfrist: '+new Date(s.expiresAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})+teamStatic(to,' Uhr (deutscher Zeit). Ist diese abgelaufen, klären Sie die erneute Bereitstellung in der App. Diese Frist ist keine Aufbewahrungsfrist.\n\n'):''}Bewahren Sie keine unnötige vollständige Kundenkopie dauerhaft auf. Berücksichtigen Sie Server, App-Daten, Papierakten, Arbeitskopien, E-Mail-Anhänge und Sicherungskopien, soweit betroffen. Wenn eine Löschung noch nicht abgeschlossen werden kann, dokumentieren Sie den offenen Punkt und einen neuen Prüftermin. Die Bestätigung speichert Ihren angemeldeten Namen und den Zeitpunkt.\n\nDiese E-Mail enthält keine Kundenakte und keinen ungeschützten Downloadschlüssel.\n\nMit freundlichen Grüßen\n${MAIL_FOOTER}`};
}
export async function processRetention({client,mailer}){
 const archive=await processArchive({client,mailer});
 const cleanup=await processArchiveClear(client);archive.cleared+=cleanup.cleared;archive.needsAttention+=cleanup.needsAttention;
 const annual=await processAnnualPurge({client,mailer});
 await result(client.rpc('la_retention_tick_v59',{}));
 const notices=await result(client.rpc('la_retention_claim_v59',{}));let accepted=0,blocked=0;
 for(const n of notices){try{
  check(mailer?.configured(),'mail_not_configured',503);
  check(n.attempts<=3,'mail_retry_exhausted',503);
  const id=await mailer.send(n.to_email,await compatibleMail(client,'retention-v59/'+n.id,n.to_email,retentionMail(n),retentionMail(n,true,false),retentionMail(n,false,false)),'retention-v59/'+n.id);
  check(await result(client.rpc('la_retention_finish_v59',{p_id:n.id,p_lease:n.lease_token,p_message:id,p_error:null})),'mail_result_uncertain',503);accepted++;
 }catch(e){const error=e instanceof OffboardingError?e.code:'retention_delivery_failed';await result(client.rpc('la_retention_finish_v59',{p_id:n.id,p_lease:n.lease_token,p_message:null,p_error:error}));blocked++;}}
 await result(client.from('la_retention_settings_v59').update({last_success_at:new Date().toISOString(),annual_last_success_at:new Date().toISOString(),last_error:blocked||archive.needsAttention||annual.needsAttention?'mail_needs_attention':null}).eq('id',1));
 return {accepted,needsAttention:blocked+annual.needsAttention,archive,annual};
}

function appArchiveMail(n,team,annual){
 const to=team?n.to_email:null,say=teamTemplate(to);
 const s=n.snapshot;const link='https://pillig-koeln.de/?page='+(n.stage==='app-archived'?'archive':'deletions&retention='+encodeURIComponent(n.task_id));
 if(annual)return {subject:n.stage==='app-archived'?'LöwenAss: Kunde im geschützten Archiv':'LöwenAss: Aufbewahrungs- und Löschprüfung',text:say`Guten Tag,\n\nBitte prüfen Sie die erforderliche Aufbewahrung und externe Ablage. Die produktive Akte wird nach bestätigter Übergabe entfernt. Ein Jahr nach dem tatsächlichen Zugangsende werden auch der verbliebene App-Eintrag und die kundenbezogenen App-Nachweise automatisch gelöscht, sofern keine offene Löschsperre besteht. Technische Fehler werden nachbearbeitet. Gesetzlich erforderliche Unterlagen sind außerhalb der App geschützt bis zum jeweiligen Fristende aufzubewahren.\n\nNächste fachliche Wiedervorlage: ${s.dueOn.split('-').reverse().join('.')}. Dieser Prüftermin ist kein automatischer Löschauftrag für die externe Ablage und verlängert keine gesetzlichen Fristen.\n\nGeschützter Vorgang:\n${link}\n\nMit freundlichen Grüßen\n${MAIL_FOOTER}`};
 const info=n.stage==='app-archived'?'Der abgeschlossene Kundenvorgang ist im geschützten Bereich „Gelöschte Kunden“ archiviert. App-Zugang und aktive Beraterzuordnung sind beendet. Es ist keine zusätzliche Ablage auf einem eigenen Server erforderlich. Bitte prüfen Sie jetzt den zulässigen Aufbewahrungsumfang und erforderliche Löschungen; die Jahreswiedervorlage ersetzt diese Erstprüfung nicht.':s.kind==='delete'?'Die dokumentierte Löschwiedervorlage ist fällig oder steht bevor. Prüfen Sie Aufbewahrungsgründe und Sperren, führen Sie die zulässige Löschung tatsächlich durch und dokumentieren Sie anschließend die betroffenen Daten, Dokumente und Kopien.':'Die Aufbewahrungs- und Löschprüfung ist fällig oder steht bevor. Prüfen Sie je Datenart, was jetzt zu löschen ist und was auf welcher Grundlage länger aufbewahrt werden muss.';
 return {subject:n.stage==='app-archived'?'LöwenAss: Kunde im geschützten Archiv':'LöwenAss: Aufbewahrungs- und Löschprüfung',text:say`Guten Tag,\n\n${teamStatic(to,info)}\n\nNächster Prüftermin: ${s.dueOn.split('-').reverse().join('.')}. Ein Prüftermin ist kein Nachweis einer Löschung und verlängert keine gesetzlichen Fristen. Die pauschale vollständige Löschung nach einem Jahr ist nicht freigegeben; erforderliche frühere Löschung und längere gesetzliche Aufbewahrung bleiben zu beachten.\n\nÖffnen Sie den Vorgang nach Anmeldung als Backoffice oder Admin:\n${link}\n\nDiese E-Mail enthält keine Kundenakte und keinen ungeschützten Downloadschlüssel. Die Unterlagen bleiben in der geschützten App.\n\nMit freundlichen Grüßen\n${MAIL_FOOTER}`};
}
