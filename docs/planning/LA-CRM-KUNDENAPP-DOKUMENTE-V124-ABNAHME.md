# Kunden-App-Dokumente – Umsetzung und Abnahme

Stand: 15.11.2026. Gehört zu P01-D05; P01 bleibt bis zur Klärung der fachlichen
Abschlusskontrolle in gemeinsamer Bearbeitung.

## Enthaltene Umsetzung

- CRM: Kunden → Kunde → Kundenakte → Kunden-App · Dokumente. Upload durch
  Dateiauswahl oder Hineinziehen; Bereich wählen oder benennen, Dokumentnamen
  vergeben, ausdrücklich bereitstellen. PDF/JPG/PNG/WebP bis 10 MB.
- Kunde: Vermögen → Meine Dokumente; Bereichsfilter, Vorschau und Download mit
  dem vergebenen Namen. Die vier Hauptpunkte bleiben erhalten.
- Veröffentlichung zurücknehmen und wiederherstellen; CRM-Datei bleibt erhalten.
  Dokumentname und Bereich sind änderbar. Dateiinhalte werden nicht überschrieben.
- Serverseitige Rollen-/Kundenprüfung und private Dateizugriffe; ganze Kundenakte
  mit Schreibrecht für VP erforderlich. Keine Freigabe durch bloßes Leserecht,
  einen Einzelvorgang, den Kunden selbst oder eine gesperrte CRM-Sitzung.
- Datenbankseitiges Betriebstagebuch ohne Rohinhalte; eigenständige CRM-Dateien im
  bestehenden Kundenpräfix des privaten Dokumenten-Buckets. Export/Archiv/Abbau
  berücksichtigen Originaldateien und später zurückgenommene Veröffentlichungen.
- Bedienhinweise im CRM-Einstieg, Managementhandbuch, separatem Bedienablauf und
  Erzeugungsvorlage der Rollenhandbücher ergänzt. Bestehende PDF-Ausgaben werden
  dadurch nicht nachträglich als neu erzeugt behauptet.

## Technische Prüfung

- TypeScript-Prüfung erfolgreich; Produktionsbuild erfolgreich.
- 35 gezielte Tests bestanden, ohne übersprungene Tests: Uploadformat und Größe,
  Verlustfreiheit von PDF-/Bildexport, manipulierte Exportpfade, Kunden-/VP-/
  Admin-/Leserecht-/Sitzungsgrenzen, Veröffentlichung, Rücknahme, direkte
  Storagezugriffe, Schutz vor Überschreiben/Löschen, Journal und bestehende
  Kunden-Navigation, Übergabe, Archivabbau sowie jährlicher Abbau.
- Datenbankverhalten lokal mit PGlite und realen Rollen/RLS geprüft.
- Zwei zusätzliche alte Prüfungen in `tests/archive-v61.test.mjs` schlagen auch
  auf dem unveränderten Ausgangscommit fehl: Erwartung Formatversion 61 statt 68
  sowie ein inzwischen überholter E-Mail-Satz. Separat am Ausgangscommit
  nachgewiesen; keine Änderung der bestehenden Aufbewahrungsregeln vorgenommen.
- Browser-/Geräteabnahme und reale Dateibereitstellung bleiben offen. Keine
  Testdokumente oder erfundenen Kundendaten im Produktivbestand angelegt.

## Reihenfolge der Live-Aktivierung

1. Native Supabase-Migration `customer_app_documents_v124` aus
   `supabase/LoewenAss_V124_Customer_app_documents.sql` anwenden. Nach zwei abgelaufenen
   Bestätigungsanfragen wurde die neue native Bestätigung angenommen und die
   Migration als `20261115091944_customer_app_documents_v124` erfolgreich angewendet.
   Keine Umgehung durch freie DDL-Ausführung oder direkte Storage-Metadatenänderung.
2. Native Tabellen-/RLS-/Triggerprüfung durchgeführt: RLS aktiv, keine direkten
   Tabellenrechte für anon/authenticated, RPC nur authentifiziert, Export nur
   service_role, vier restriktive Storage-Schutzregeln, Bucket privat, Journal-
   und Archivschutz-Trigger vorhanden, keine produktiven Testzeilen.
   Sicherheitsadvisors erneut ausgeführt.
3. Vorhandene Edge Function `customer-offboarding` mit unveränderten übrigen
   Quelldateien und den geprüften Ergänzungen aus `data.mjs`, `package.mjs` und
   `document-format.mjs` aktualisieren. Bestehende Authentifizierung beibehalten.
   Die Live-Quelldateien wurden mit dem Ausgangscommit verglichen; keine
   Abweichungen in den Textmodulen festgestellt. Aktualisierung erfolgreich:
   Edge Function Version 20 aktiv; bestehende Authentifizierung beibehalten.
4. Exakten gebauten Quellstand `370eda20a25133385f5935e0f2568559a01a337d`
   als Site-Version 124 gespeichert und am 15.11.2026 erfolgreich veröffentlicht.
   Bestehenden öffentlichen Plattformzugang und eigene App-Anmeldung erhalten.
   Produktionsadresse: https://pillig-koeln.de .
5. Mit berechtigten Testkonten bestätigen: hochladen → bereitstellen → als Kunde
   ansehen/herunterladen → zurücknehmen → neuer Kundenabruf gesperrt. Fremde
   Kunden und VP ohne Schreibrecht müssen abgewiesen werden. Diese manuelle
   Abnahme ist keine automatische fachliche Freigabe oder ISO-Zertifizierung.

Datenbank, Dokumentexport und Website-Version 124 sind aktiv. Die manuelle
Browser-/Geräteabnahme ist noch offen; die technische Veröffentlichung ersetzt
diese fachliche Abnahme nicht.
