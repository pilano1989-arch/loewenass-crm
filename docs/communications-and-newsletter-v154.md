# Nachrichten, Newsletter und Kundeninformation v154

Stand 22.11.2026. Siehe vollständige Bedienhinweise in LA-HB-CRM-MANAGEMENT-001.md.

- Admin/BO: Nachrichten & Newsletter. Echte serverseitige Daten; keine lokale Demo. Entwurf mit Revision speichern, Vorschau und Empfänger bestätigen, danach für nächsten Montag 10 Uhr Europe/Berlin speichern. An Montagen wird für die nächste Woche geplant.
- Versände außerhalb Partner-Exit können ausschließlich durch den geschützten serverseitigen Scheduler ab ihrem gespeicherten Termin ausgelöst werden. Ab 10 Uhr werden kleine Gruppen abgearbeitet; Browser darf geschlossen sein. Sommer-/Winterzeit berücksichtigt. Zurückziehen stoppt noch nicht übermittelte Nachrichten; Bearbeiten öffnet den Inhalt für eine neue Freigabe.
- Pflicht zur aktuellen Newsletter-Einwilligung wird bei Auswahl und nochmals vor jedem Versand durchgesetzt. Nachweis enthält Wortlaut, Version und Zeitpunkte; Token nur privat. Kein Default-opt-in und keine Nutzung von user_metadata als Versandberechtigung. Registrierung speichert dort ausschließlich den Wunsch nach einer getrennten Bestätigung. Anmeldung selbst erst nach geheimer Mailbestätigung.
- Bestätigungslink 48 Stunden gültig. Abmeldelink ohne Login, expliziter POST-Klick, in jeder Kundennewsletter-Mail. Kein Öffnungs-/Klicktracking. Geänderte Empfängeradressen erfordern neue Anmeldung. Technische Queue/Token/Outbox sind vom Geschäftsjournal ausgeschlossen.
- Partner-Exit: tatsächlich verschobene Kunden; feste Serviceinformation mit aktuellem Ansprechpartner, Auswahl/Alle und explizite Vorschau. Direktversand bleibt möglich. Tatsächlicher SMTP-Beleg löst Kontaktnachweis aus, unabhängig von Werbeeinwilligung. Bei Stale-Write/Adress-/Zuordnungswechsel kein falscher Abschluss.
- SMTP: bestehender Absender, bestehendes TLS, dauerhafte eindeutige Idempotenz pro Empfänger. Unklare SMTP-Annahme niemals automatisch erneut senden. Bekannte SMTP-Ablehnung maximal drei Versuche. Einzelne To-Adresse, kein CC/BCC-Verteiler.
- Zwei NRW-Arbeitstage für ersten Kontaktversuch. Ein erfolgloser Versuch bleibt offen; erster Versuch und Abschluss werden getrennt geführt.
- Prüfungen verwenden synthetische Daten und simulierten SMTP. Kein Produktions-Testversand. Praktischer Ende-zu-Ende-Test bleibt offen. Keine Rollen-PDFs neu erzeugt.

## Veröffentlichung und Nachweise

Website-Version 153 erfolgreich veröffentlicht am 22.11.2026 14:04:42 UTC. Commit 7fd026a852820d0b3a716d1f2a6d65869120f49d; Deployment appgdep_6b02f66921f881918a54df6d5b44ed89; Runtime-Revision 2 unverändert. Migration 20261122140112 nativ angewandt. Beide neuen Edge-Funktionen ACTIVE v1 und Runtime-Dateien bytegleich.

Native Rechteprüfung: anon/authenticated kein Workerzugriff; service_role erlaubt; authentifizierte Mitarbeiter können Token nicht direkt lesen. Neue Tabellen RLS-geschützt, Journal nur an Geschäftstabellen, keine zusätzlichen Warnkategorien. Geschützter Leerlaufaufruf 61687: HTTP 200, accepted=0, stopped=0, unconfirmed=0. Keine produktiven Nachrichten oder Kundenanmeldungen angelegt. Öffentliches Newsletter-Fenster mit korrekter Löwen-Bildmarke visuell geprüft; CRM-Einstieg zeigt die reguläre Anmeldung. Privater Rollen-/Browser- und echter Versandtest bleiben offen.
