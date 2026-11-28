# Löwen Assurance

Für neue und überarbeitete Unternehmensdokumente den aktuellen Layoutstandard
in `docs/loewen-assurance-layout.json` und `docs/document-layout.md` verwenden.
Bestätigte Referenz: aktuelles Dokumentenpaket, weißer Hintergrund, schmale
blau-silberne Linien, Serifentitel und kleine Bildmarke oben rechts.
Die Bedürfnispyramide ist keine allgemeine Handbuch-Layoutvorlage.

Die gemeinsame Druckgestaltung ist in `scripts/loewen_document_style.py`
implementiert. Spezialschriften in Originalvorlagen erhalten.
Vertrauliche Admin-Ausgaben ausschließlich außerhalb des Repositorys erzeugen.

## Betriebstagebuch
Geschäftliche Änderungen werden datenbankseitig erfasst. Neue Felder bestehender
protokollierter Tabellen sind automatisch abgedeckt. Neue Geschäftstabellen in
public/private mit la_-Präfix werden durch la_business_audit_auto_v95 eingebunden;
abweichende Namen müssen ausdrücklich mit einem Geschäftsdaten-Trigger angebunden
werden. Technische Auth-, PIN-, Token-, Job-, Log- und Migrationstabellen bleiben
ausgenommen. Bei jedem neuen Geschäftsbereich die Triggerabdeckung prüfen und
mit einem Verhaltenstest absichern. Keine Release-, Deployment- oder DDL-Einträge
ins Betriebstagebuch schreiben. Feldnamen erfassen, keine vertraulichen Rohwerte.
