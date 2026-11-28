# V52 — Dokumentation zum Löschvorgang

Stand: 13.10.2026. Bestehendes Projekt `appgprj_6a9218d5b4a48191a399a1eeb9c7fd11`.

## Ergebnis

- Eigener Dialog „Dokumentation“ je Löschantrag, zusätzlich im Export-/Abschlussdialog erreichbar.
- Aktive Backoffice- und Admin-Konten können dokumentieren; Admin muss die Übernahme begründen. Kunden, Berater und inaktive Mitarbeiter werden serverseitig ausgeschlossen.
- Strukturierte Prüfschritte, Ergebnis, Begründung/Nachweisreferenz, nächster Schritt und Termin. Neuester manueller Vermerk pro Prüfschritt bildet den aktuellen Prüfstand. Historie bleibt erhalten; Berichtigungen referenzieren ihr Original.
- Bearbeiter aus aktueller Datenbankrolle, Zeitstempel vom Server. Kein direkter Schreibzugriff auf die Dokumentation; RPC mit idempotenten Speicherbelegen. UPDATE, DELETE und TRUNCATE sind gesperrt.
- Technische Änderungen am Antrag, Unterlagenpaket und Prozessereignisse erzeugen separate automatische Einträge. Nur ausdrücklich ausgewählte Felder werden erfasst, keine Downloadcodes oder Tokens. Jeder Eintrag schreibt atomar einen Verweis ins Betriebstagebuch. Scheitert das Protokoll, scheitert die Änderung.
- Bestehende Anträge erhalten einen ausdrücklich gekennzeichneten Ausgangsstand; fehlende historische Schritte werden nicht erfunden.
- Server erzwingt fünf dokumentierte Prüfungen vor Zugangsdeaktivierung sowie nächsten Schritt und gültigen Termin zur Aufbewahrung. Die Oberfläche erklärt diese Sperre. Bereits abgeschlossene Vorgänge behalten ihren Status.
- Verlauf lädt jeweils 50 Einträge per stabilem Zeit-/ID-Cursor; keine Beschränkung auf das erste API-Limit von 1.000 Datensätzen.

## Prüfung

- 6 neue ausführbare Datenbanktests gegen die tatsächliche Migration: Rechte/RLS, echte Akteure, Unveränderlichkeit, Idempotenz, Berichtigungen, Wiedervorlagen, automatische Datenminimierung, atomare Protokollierung und Abschlusssperre.
- 60 bestehende Tests für Löschung, Kundenabläufe, Offboarding, administrativen Mailversand und Benutzerverwaltungsrechte bestanden.
- Alle 7 öffentlichen HTML-Routen gerendert; Produktionsbuild erfolgreich. Bekannte Hinweise zu Chunkgröße und Vinext-Routenklassifizierung bleiben bestehen.
- Migration `20261013202934_deletion_documentation_v52.sql` auf bestehendem Supabase-Projekt angewendet.
- Live: anonyme Lese-/RPC-Rechte fehlen, Browserrolle kann nicht direkt einfügen, Service-Rolle kann Dokumentation nicht verändern; alle 7 Schutz-/Erfassungstrigger installiert.
- Live-Funktion mit ausschließlich synthetischem Backoffice- und Kundenkonto innerhalb einer vollständig zurückgerollten Transaktion geprüft: realer Akteur, idempotenter Speicherbeleg, genau ein zugehöriger Tagebucheintrag, Änderungsschutz und Abschlusssperre. Keine Testkonten oder Testvermerke bleiben zurück; keine E-Mails versandt.

## Grenzen und nächste Abnahme

- Ein echter Browserzugang für visuelle und interaktive QA stand nicht zur Verfügung. Dialog, Speichern, Berichtigung und Wiedervorlage müssen noch durch einen berechtigten Nutzer im Browser abgenommen werden.
- Bestehende automatisierte Tests prüfen jeweils ihre damalige Migration; der neue V52-Test prüft zusätzlich die Kombination aus V47, V51 und V52 einschließlich des aktuellen Abschlusses.
- Unveränderlichkeit gilt gegenüber den App-Rollen und normalen SQL-Änderungen; kein externer manipulationssicherer WORM-Nachweis gegenüber Datenbankeigentümern.
- Keine pauschale Datenschutzfreigabe. Aufbewahrungsgründe und Fristen werden durch das Backoffice fallbezogen bestimmt. Ein Tagebucheintrag beweist eine dokumentierte Prüfung, nicht deren inhaltliche Richtigkeit.
- Deaktivierung ist keine vollständige Datenlöschung. Die spätere Löschung aufbewahrter Bestandsdaten bleibt eine separate offene Funktion. Bestehender Leer-Konto-Löschpfad verwendet weiterhin Pflichtbegründung und unveränderliches Betriebstagebuch.
- Danach: frische Selbstregistrierung in privatem Browserfenster, Bestätigungsmail, Bestätigungslink und Anmeldung durch Nutzer testen.
