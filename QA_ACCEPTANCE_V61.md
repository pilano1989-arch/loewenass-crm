# V61 — Gelöschte Kunden: geschütztes App-Archiv

14.10.2026. Auftrag: Unterlagen an Kunden, anschließend App-Archiv nur für Admin/Backoffice, Entzug der Beraterzuordnung. Gewünschte pauschale Vollständiglöschung nach einem Jahr ist ausdrücklich nicht aktiviert: Kategorien, Rechtsgrundlagen und gegebenenfalls längere/sofortige Löschpflichten sind nicht abschließend geklärt.

## Verhalten
- Kunde erhält den vollständigen vorgesehenen Unterlagenexport weiterhin per E-Mail mit persönlichem Downloadlink und Zusatzcode. Kein ungeschützter Dossier-Anhang. Neue Pakete ergänzen eigene Empfehlungs-/Prämieninformationen, Investmentparameter und Mandatserklärungen; fremde Empfehlungskontaktdaten werden nicht angefordert.
- Erst der tatsächliche, bereits dokumentierte Abschluss nach der bisherigen 24h-Ankündigung archiviert den Kunden. Keine offenen Sperrtermine werden vorgezogen oder verschoben.
- Logisches Archiv in der vorhandenen geschützten Datenbank und den bisherigen privaten Dokumentenspeichern; keine zusätzliche Dossierkopie und keine externe Serverablage.
- Der laufende Kundenbestand filtert archivierte Kunden aus. Menü „Gelöschte Kunden“ zeigt für Admin/Backoffice lesbare Daten und Originaldokumente, Einzeldatei- und Paketdownload.
- Transaktional: Profil deaktiviert/archiviert, beide Beraterzuordnungen entfernt, Refresh-Tokens/Sitzungen widerrufen. Alter JWT genügt nicht für Datenzugriff. Chat- und Hinweisrechte prüfen den aktuellen Kundenstatus. Reaktivierung/Rollentausch/Neuzuordnung archivierter Kunden wird auch serverseitig abgewiesen.
- Die gültige persönliche Unterlagenfreigabe bleibt bis zu ihrer eigenen Frist für den Kunden nutzbar. Bereits heruntergeladene externe Kopien werden durch die Zugriffssperre nicht zurückgerufen.
- Jahresziel wird ab tatsächlichem Zugangsende berechnet. Die offene Rechtsgrundlagen-/Löschumfangsprüfung erscheint sofort als Aufgabe, damit Daten nicht pauschal ein Jahr ungeprüft liegenbleiben. Bereits zugesagte frühere Prüftermine werden nicht verlängert.
- Alte unverändert automatisch angelegte Serverablage-Aufgaben werden in der UI durch den neuen Ablauf abgelöst, ihre Historie bleibt erhalten. Manuelle Fristentscheidungen bleiben bestehen. Neue Backoffice-Mails führen zum App-Archiv statt zum externen Serverauftrag.
- Archivierung und Dateiausgabe werden im Betriebstagebuch vermerkt. Archivierung ist keine vollständige Löschung, kein physisches Verschieben auf einen anderen Server und keine pauschale gesetzliche Aufbewahrungsfreigabe.
- Nachweise/Backups sowie endgültige vollständige Löschung sind noch gesondert zu regeln. Keine automatische Purge-Funktion angelegt.

## Prüfung
- 53 automatisierte Tests bestanden, keine übersprungen: Archive/Rollen/Export, V56–V58, V59-Versand, V57-Datenbank, SMTP und bisherige Zugriffsgrenzen.
- Zusätzlich 7 öffentliche Routen aus dem finalen Produktionsbuild erfolgreich gerendert (60 verschiedene Prüfungen insgesamt).
- Neuer Produktionsbuild erfolgreich. Neuer Archivbereich ohne zusätzliche TypeScript-Fehler; 5 bekannte Vorbefunde in unveränderten Bestandsdateien bleiben.
- Live-Migration erfolgreich. scripts/verify-archive-v61.sql prüft synthetisch Archivierung, Entzug, Reaktivierungssperre und Journal; vollständiger Rollback, keine E-Mail.
- Edge customer-offboarding v10 ACTIVE; SHA fbd48183f4442368ab2305f45bbd2fb0fdb35ac17e605f52875a242e27be9307.
- Sicherheitsberater vor/nach unverändert: RLS ohne Policy 3 Info, pg_net public 1, bestehende anon SECURITY DEFINER 1 / authenticated 18, Passwort-Leak-Schutz 1. Keine neue Warnung.
- Vor Migration nur aggregiert geprüft: 0 bestehende V17-Archive, 0 bereits abgeschlossene/inaktive Kandidaten. Kein vorhandener Kundeninhalt für Entwicklung abgerufen.
- Kein interaktiver Browser-Rollentest. Der bereits vereinbarte echte 24h-Test steht weiter aus; anschließend Archivanzeige und fehlender Beraterzugriff gemeinsam prüfen.

## Bedienung
1. Unterlagenprüfung und Versand wie bisher abschließen; Zugang beenden beauftragen.
2. Nach Ablauf der tatsächlich angekündigten 24h-Frist erfolgt die Sperrung und Archivierung automatisch.
3. Admin/Backoffice: Menü „Gelöschte Kunden“, Kunden auswählen, Daten oder Originale bei Bedarf lesen/herunterladen.
4. „Aufbewahrung & Ausnahmen prüfen“ öffnet die begründeten Fristen. Ein Prüftermin darf nicht als vollzogene Datenlöschung bestätigt werden.

Rechtliche Quelle, gelesen 14.10.2026: https://www.baden-wuerttemberg.datenschutz.de/dein-recht-auf-loeschung/ — erforderliche Löschung ohne unnötige Verzögerung; Ausnahmen u. a. gesetzliche Speicherung und Rechtsansprüche. Ein Jahr ist keine universelle Ersatzregel.
