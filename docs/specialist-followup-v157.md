# Spezialistenrückmeldung: fallbezogene Wiedervorlage

P06-D09, bestätigt am 22.11.2026. Ergänzt die bestehende Spezialistenannahme um ein explizit gewähltes Datum. Kein neues Menü und für normale Vorgänge keine zweite Aufgabe. Die frühere interne Wiedervorlage bleibt gespeichert und gewinnt in der Aufgabenanzeige; externe Fristen bleiben eigenständig.

Private Annahmetabelle erhält followup_on und bestätigte Rückmeldung mit tatsächlicher Person/Zeitpunkt der Dokumentation. Historische Annahmen werden nicht künstlich ergänzt. save verlangt ein gültiges, nicht vor der Annahme liegendes Datum; neue/geänderte Planung ab heute (Europe/Berlin). Bereits überfälliges unverändertes Datum bleibt bei Metadatenkorrektur zulässig. Gleicher Termin erhält einen bestätigten Eingang, ein anderer Termin oder erneute Annahme eröffnet die Nachverfolgung erneut.

Die bestehende geschützte API nutzt vollständige Vorgangsrechte, aktive Rolle, echte entsperrte Sitzung und Konkurrenzschutz. followup_done benötigt ausdrückliche Bestätigung; followup_reopen korrigiert einen irrtümlichen Abschluss. Statusänderung schließt weder Vorgang noch andere Pflichten. Rücknahme oder geschlossener Vorgang unterdrückt die Aufgabenanzeige. Kein automatischer Eingang nach Zeitablauf und kein Versand.

Arbeitskorb projektiert den früheren Termin auf das vorhandene Vorgangsitem. Bei aktiver Vertretung nur eines Prozessschritts bleibt die allgemeine Betreuungsaufgabe beim Vorgangsverantwortlichen; dafür separates, nicht delegierbares Item. Schrittvertretung erhält keine Spezialistendaten. Bestehende Rollen-/Teamabgrenzung wird zusätzlich geprüft. Eigene/Team-Zähler enthalten die Ausnahmeaufgabe genau einmal.

Geschäftsjournal enthält tatsächliche Akteure und Feldnamen; keine Rohwerte. Bestehender Trigger deckt die neuen Felder ab. RLS und Direktzugriff unverändert gesperrt. Keine DDL-/Release-Einträge im Geschäftsjournal. Testdaten ausschließlich lokal und synthetisch. Rollenhandbuchquellen und Onlinehilfe aktualisiert, Rollen-PDFs nicht neu erzeugt. Praktischer Rollen-/Browserdurchlauf bleibt offen.

## Veröffentlichung

45 relevante Prüfungen bestanden, keine übersprungen. TypeScript, Handbuchsyntax und diff-Prüfung bestanden. Native Migration 20261122145823 angewandt. RLS, Geschäftsjournaltrigger und verweigerte direkte Clientrechte geprüft; Warnkategorien unverändert. Produktive Annahmen und Rückmeldedaten = 0, keine realen Vorgänge verändert. Kanonischer Produktionsbuild erfolgreich. Website-Version 156, Commit 5b5c51abf74acdcb2f4b3b69f04b587b457bc4a5, Deployment appgdep_6b0303723c308191bc20d061a8bba0bc erfolgreich am 22.11.2026 um 15:00:20 UTC (16:00 Uhr Europe/Berlin). Runtime-Revision 2 unverändert. Veröffentlichter CRM-Einstieg nach Neuladen erreicht reguläre Anmeldung; privater Rollen-/Browserdurchlauf bleibt offen.
