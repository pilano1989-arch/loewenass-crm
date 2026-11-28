# V57 – Automatisches Zugangsende mit Kundeninformation

Stand: 14.10.2026. Aufbauend auf V56 / Commit 14d6c8f9dc83f4026548de676fa993903bbc916f.

## Ablauf

1. Admin/Backoffice prüft das vollständige Paket, bestätigt Aufbewahrung und Versand.
2. Nach den beiden gespeicherten Versandannahmen ist „Zugangsende beauftragen“ sofort nutzbar. Der Auftrag wird dauerhaft gespeichert. Ein erneuter Klick verschiebt ihn nicht.
3. Der minütliche, separat authentifizierte Hintergrunddienst sendet dem Kunden die Fristinformation. Sie erklärt die mindestens 24 Stunden, den unabhängigen Unterlagenlink und die getrennte Aufbewahrungsprüfung. Die Originalmail neuer Pakete weist bereits darauf hin. Bereits versandte V56-Pakete und deren Versandaufträge bleiben unverändert.
4. Erst die gespeicherte Versandannahme der Fristmail startet die mindestens 24 Stunden. Der tatsächliche Termin ist das Maximum aus diesem Zeitpunkt + 24 Stunden, ursprünglichem Antragsfristende und ursprünglicher Paketfreigabe + 24 Stunden. Die Kundenansicht und die Backoffice-Ansicht zeigen den gespeicherten Termin in Europe/Berlin.
5. Bei Fälligkeit prüft der Dienst Auftrag, Frist, unverändertes Paket, dokumentierte Freigabe, aktive Admin-/Backoffice-Berechtigung und aktuelle Empfänger erneut. Die Datenbank deaktiviert den Zugang atomar mit dem Abschlussprotokoll. Erst anschließend wird die Berater-Abschlussmail gesendet.
6. Der Download bleibt bis zum eigenen Ablaufdatum nutzbar. Die Aufbewahrungs-/Datenlöschprüfung bleibt gesondert offen.

Keine zusätzliche Backoffice-E-Mail. Auftrag, Abschluss und Klärungsbedarf erscheinen intern und im unveränderlichen Verlauf. Temporäre eindeutige Versandablehnungen werden höchstens dreimal versucht. Unklarer SMTP-Ausgang wird nicht erneut gesendet. Keine Sperre bei fehlender Fristinformation. Fehler nach bereits erfolgter Sperre werden ausdrücklich als offene Beratermail dargestellt. Ein bereits gespeicherter Auftrag benötigt keinen offenen Browser.

## Geprüft

- 71 automatisierte Tests für Export, Kundentexte, SMTP-Idempotenz, Berechtigungen, Dokumentation, Fristberechnung, Auftragswiederholung, Ausführung, Fehlerbehandlung und bestehende Lebenszyklusfunktionen: erfolgreich.
- 7 öffentliche HTML-Routen aus dem Produktionsbuild: erfolgreich.
- Produktionsbuild: erfolgreich. Kein neuer TypeScript-Fehler; die fünf bereits vor V57 dokumentierten Fehler in admin-user-client, consultation-notes und Cloudflare-Typen bestehen weiterhin.
- `scripts/verify-offboarding-v57.sql`: erfolgreich in der produktiven Datenbank, ausschließlich synthetische Daten; alle Änderungen zurückgerollt, keine SMTP-Aufrufe.
- SQL prüft sofortige Auftragserteilung ohne Sperre, unveränderten Termin bei Wiederholung, Sperrverbot ohne Fristmail bzw. vor Ablauf von 24 Stunden, echte spätere Deaktivierung, tatsächlichen Bearbeiter, interne Meldungen und geschützte Funktionsrechte.
- Die Sicherheitsmeldungen vor/nach der Migration sind in Kategorien und Anzahl unverändert. Kein anonymer oder browserseitiger Zugriff auf die Ausführungsfunktionen; die Kundenstatusfunktion begrenzt sich serverseitig auf den aktiven eigenen Kunden und dessen neuesten Antrag.
- Produktiver Cron `loewenass-offboarding-close-v57`: aktiv, minütlich. Lauf vom 14.10.2026 10:32 UTC erfolgreich; Worker bestätigt um 10:32:03.207 UTC. Zu diesem Zeitpunkt keine Kundenaufträge eingeplant.
- Edge Function `customer-offboarding`: Version 7 ACTIVE, eigene Staff-/Job-/Download-Authentifizierung, bestehende verify_jwt=false-Konfiguration beibehalten. Hash a01d6dc1241af93eccd7cf350be3599d60ce236b03a5ce299ccf9eb1c55c08f1.

## Verbleibender gemeinsamer Praxistest

App neu laden → bestehenden Test-Löschvorgang öffnen → Checkbox zur automatischen Beendigung setzen → „Zugangsende beauftragen“. Fristmail im Kundenpostfach prüfen, angezeigten Sperrtermin kontrollieren. Nach mindestens 24 Stunden prüfen: Zugang gesperrt, Berater-Abschlussmail angekommen, Unterlagenlink weiterhin innerhalb seiner Laufzeit nutzbar. Während des Tests keine vorgezogene Sperre und keine Fristverkürzung.

Kein tatsächlicher 24-Stunden-Durchlauf und kein bestätigter Posteingang der neuen Fristmail in dieser Implementierungsrunde. Browser-QA nicht verfügbar; daher keine interaktive UI-Prüfung behauptet. Keine bestehenden Kundenwerte geändert, kein Kunde durch Installation eingeplant oder deaktiviert.
