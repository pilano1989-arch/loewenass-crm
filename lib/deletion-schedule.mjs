const dateTime = new Intl.DateTimeFormat('de-DE', {dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
export function deletionScheduleHint(schedule, {loading=false,failed=false,now=Date.now()}={}) {
 if (loading) return 'Geplantes Zugangsende wird geladen …';
 if (failed || !schedule) return 'Geplantes Zugangsende konnte nicht geladen werden. Bitte erneut öffnen.';
 if (schedule.close_state==='blocked') return 'Zugangsende angehalten – bitte den Vorgang prüfen.';
 if (schedule.due_at) {
  const time=Date.parse(schedule.due_at);
  if (!Number.isFinite(time)) return 'Geplantes Zugangsende konnte nicht geladen werden. Bitte erneut öffnen.';
  return 'Geplantes Zugangsende:\n'+dateTime.format(new Date(time))+' Uhr (deutscher Zeit).'+(time<=now?' Bearbeitung noch ausstehend.':'');
 }
 return schedule.scheduled
  ? 'Termin noch offen – die 24-Stunden-Frist beginnt mit Versand der Fristmail.'
  : 'Termin noch offen – das automatische Zugangsende wurde noch nicht beauftragt.';
}
