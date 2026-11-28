# LöwenAss – schlanke Löschübersichten V69

Stand: 16.10.2026. Ausgangspunkt: veröffentlichte V68, Commit bc52ae63e3207a974b242348803194ff8edc765d.

## Änderung

- Entfernt: Verweis „Aufbewahrungsprüfung / offene Löschsperre ansehen“ in der Einzelakte gelöschter Kunden.
- Entfernt: gesamtes Frontend-Modul „Sonderfälle & bisherige Aufbewahrungsvermerke“ einschließlich Formulare, Anlage/Bearbeitung/Bestätigung, Historienanzeige, Download-Handler und globalem Wiedervorlage-Banner mit dessen regelmäßigen Datenabfragen.
- Löschanträge laden nur requested/approved/processing/failed ohne completed_at. Fehlgeschlagene, noch unerledigte Vorgänge bleiben zur Klärung sichtbar. Abgelehnte, zurückgenommene und abgeschlossene Anträge gehören nicht in die Arbeitsliste. Die Suche arbeitet auf derselben Auswahl.
- Entfernt: paralleler Abruf alter Archivdaten, Archivdialog mit Rohdaten-PDF/Einzelmandaten, Archiv-Kachel und überholte Completed-Zweige in der Antragsliste.
- Alte direkte request-Links auf completed-Anträge werden über eine minimale, weiter RLS-geschützte Abfrage in die Einzelansicht unter Gelöschte Kunden weitergeleitet.
- Fehlermeldung verweist nicht mehr auf das entfernte Fenster.

## Grenzen und Nachweise

Keine Kundendatensätze abgerufen oder verändert. Keine Datenbankmigration, keine Änderung an Auth, Rollen, RLS, Mailversand oder Hintergrundjobs. Bereits dokumentierte Nachweise und tatsächliche Löschsperren bleiben erhalten; diese dürfen nicht durch Entfernen einer Bedienoberfläche aufgehoben werden. Alte Sperren erfordern bei Bedarf eine technische Klärung. Die Jahreslöschung nutzt weiterhin die vorhandenen serverseitigen Prüfungen.

Produktionsbuild erfolgreich. 19 gezielte Tests ohne Fehler/Skip: annual-db-v68, annual-purge-v68, archive-db-v67, archive-clear-v67, archive-download-v66. Sie belegen den unveränderten Schutz und Ablauf des Downloads und der Löschautomatik; sie sind keine interaktive Prüfung der geänderten Oberfläche. Quellprüfung bestätigt Entfernung aller Modulimporte und der alten Bedienelemente sowie konsistente Statusauswahl. Kein unterstützter Browser-QA-Kanal verfügbar, deshalb keine Browser-/Geräteabnahme behauptet.
