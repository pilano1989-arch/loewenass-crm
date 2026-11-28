export const isBackoffice=to=>typeof to==='string'&&to.trim().toLowerCase()==='backoffice@loewenass.de';
// Apply only to developer-authored template segments, never customer names,
// notes, links or other interpolated values. Other recipients keep their text.
const phrases=[
 ['Guten Tag,','Liebes Backoffice-Team,'],
 ['Sie wurden','Ihr wurdet'],
 ['Falls Sie diese Einladung nicht erwartet haben','Falls ihr diese Einladung nicht erwartet habt'],
 ['Falls Sie die Anfrage nicht veranlasst haben','Falls ihr die Anfrage nicht veranlasst habt'],
 ['legen Sie Ihr eigenes Passwort fest','legt euer eigenes Passwort fest'],
 ['um Ihr Passwort festzulegen','um euer Passwort festzulegen'],
 ['Ihr Passwort wird','Euer Passwort wird'],
 ['für Ihren LöwenAss-Zugang','für euren LöwenAss-Zugang'],
 ['Ihren angemeldeten Namen','euren angemeldeten Namen'],
 ['Ihrem Namen','eurem Namen'],
 ['Öffnen Sie','Öffnet'],['öffnen Sie','öffnet'],
 ['laden Sie','ladet'],['speichern Sie','speichert'],
 ['Prüfen Sie','Prüft'],['prüfen Sie','prüft'],
 ['Bestätigen Sie','Bestätigt'],['bestätigen Sie','bestätigt'],['klären Sie','klärt'],
 ['Bewahren Sie','Bewahrt'],['Berücksichtigen Sie','Berücksichtigt'],
 ['dokumentieren Sie','dokumentiert'],['Löschen Sie','Löscht'],
 ['führen Sie','führt'],['legen Sie','legt'],
 ['bestimmen Sie','bestimmt'],['fordern Sie','fordert'],
 ['kontaktieren Sie','kontaktiert'],['Geben Sie','Gebt'],
 ['ignorieren Sie','ignoriert'],['finden Sie','findet ihr'],
 ['Mit freundlichen Grüßen','Viele Grüße'],
];
export function teamStatic(to,text){return isBackoffice(to)?phrases.reduce((s,[a,b])=>s.replaceAll(a,b),text):text;}
export const teamTemplate=to=>(parts,...values)=>parts.reduce((text,part,i)=>text+teamStatic(to,part)+(i<values.length?values[i]:''),'');
