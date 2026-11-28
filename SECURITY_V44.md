# V44 – gezielte Absicherung des Betriebstagebuchs

Geprüft am 12.10.2026, ausgehend von Site-Version 43.

## Änderung

`public.la_record_staff_action_v35` ist ausschließlich für den vertrauenswürdigen
Serveraufruf mit `service_role` vorgesehen. Der Worker prüft zuvor das Zugriffstoken
und die aktive Admin-/Backoffice-Rolle. Die Datenbankfunktion überprüft weiterhin,
dass die zugeordnete Mitarbeiter-ID aktiv und berechtigt ist.

In Produktion bestanden direkte EXECUTE-Rechte für `anon` und `authenticated`.
Die frühere Sperre für `PUBLIC` entfernte diese direkten Rechte nicht. V44 entzieht
deshalb alle drei Freigaben ausdrücklich und erhält nur den Serverzugriff
(zusätzlich zu den administrativen Rechten des Datenbankeigentümers).

Auch das V35-Installationsskript wurde korrigiert, damit eine erneute Anwendung
die Clientrechte nicht bestehen lässt. Keine globalen Default-Privileges,
Kundendatensätze, Fondspakete oder Benutzerrollen wurden geändert.

## Nachweise

- Build erfolgreich; vollständiger Testlauf: 84 bestanden, 0 fehlgeschlagen,
  0 übersprungen.
- Die Datenbankmigration prüft ihre eigene Nachbedingung und bricht bei weiter
  bestehenden Clientrechten ab.
- Produktive Rechteprüfung nach Anwendung: `anon=false`, `authenticated=false`,
  `service_role=true`.
- Der Supabase Security Advisor meldet diese Funktion nicht mehr als durch
  anonyme oder angemeldete Clients ausführbar. Andere Meldungen sind gesondert
  zu prüfen; dies ist keine vollständige Sicherheits- oder DSGVO-Freigabe.
- Drei isolierte PostgreSQL-Regressionstests prüfen Client-Sperre, erlaubte
  Serveraufrufe, ungültige Mitarbeiter-IDs und wiederholte Anwendung.
- Die überholten Tests zur früheren Rechnerüberschrift und zum leeren
  Start-Fondspaket prüfen jetzt die vereinfachte Ansicht, explizite Pending-
  Testdaten sowie das reale Paket einschließlich Archividentität.

Die Datenbanktests benötigen `LOEWENASS_PGLITE_MODULE` mit dem absoluten Pfad zum
ESM-Einstieg von `@electric-sql/pglite` (geprüft mit 0.5.8). Sie verwenden nur eine
isolierte In-Memory-Datenbank. Vollständiger Lauf nach dem Build:

```sh
node --test --test-concurrency=1 tests/*.test.mjs
```

Ohne gesetzten Modulpfad werden die bisherigen optionalen Datenbanktests
übersprungen; ein solcher Lauf ist keine vollständige Abnahme. Echte Browser-,
E-Mail- und Dokumentenabläufe mit Testkonten bleiben separat zu prüfen.

Ein Rückwechsel der Site-Version darf die Datenbankrechte nicht wieder öffnen.
