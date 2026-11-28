# V48 – Hetzner-Versand für Unterlagen und Kundenabschluss

Stand: 13.10.2026. Ergänzt V47; die dortige Resend-Konfiguration und deren Wiederholungslogik sind durch diese Fassung ersetzt.

## Versandkonfiguration

- Bestehendes Hetzner-Postfach: info@loewenass.de.
- Anzeigename: LöwenAss Kundenservice. Antwortadresse: info@loewenass.de.
- Server: mail.your-server.de, Port 465, implizites TLS, mindestens TLS 1.2, Zertifikatsprüfung aktiv.
- Einziges neues Geheimnis: OFFBOARDING_SMTP_PASSWORD in Supabase Edge Function Secrets. Es wird ausschließlich zur Laufzeit in der Edge Function verwendet. Kein Abruf des Passwortwerts durch den Assistenten, keine Speicherung im Repository und keine SMTP-Debugprotokolle.
- Nodemailer 10.1.0 fest gebunden. Keine Resend-Aufrufe mehr. Betrifft Unterlagen-, Code- und Beraterstatusmails; Supabase Auth-Mails bleiben separat konfiguriert.

## Wiederholungen und Zugriffsschutz

Vor jedem SMTP-Versand wird ein Auftrag atomar beansprucht. Die nur serverseitig zugängliche Tabelle speichert Schlüssel-/Inhaltsprüfsummen, Status und eine deterministische Message-ID; keine Empfängeradresse, keinen Inhalt und keine Zugangsdaten. Bestätigte Aufträge liefern bei Wiederholung denselben Beleg, ohne erneut zu senden. Bei sicherer Ablehnung sind insgesamt höchstens drei Versuche zulässig. Unklarer Status, Verbindungsabbruch nach DATA oder Datenbankausfall nach SMTP-Annahme sperren automatischen Neuversand. Auch veraltete Sperren werden nicht automatisch aufgehoben. Eine Message-ID allein ist keine SMTP-Idempotenzgarantie.

Bei unklarem Status muss ein berechtigter Betreiber anhand des Hetzner-Protokolls und der Message-ID die Annahme klären. Ohne belastbaren Beleg keinen Status auf „abgelehnt“ setzen, keine Sperre entfernen und kein neues Paket nur zur Umgehung der Sperre anlegen. Es gibt bewusst keinen allgemein zugänglichen Entsperr-Endpunkt. Der bisherige 23-Stunden-Zeitraum für das Fortsetzen einer Teilfreigabe bleibt eine zusätzliche Grenze und erlaubt keinen erneuten SMTP-Versand bei unklarem Status.

RLS aktiv; Tabellen-/RPC-Zugriff für anon und authenticated entzogen, service_role ausdrücklich berechtigt. Live-Rechteprüfung bestätigt keinen Lese- oder Claim-Zugriff für Browserrollen. Bestehende Rollen-, Empfänger-, Region-, Paket- und Abschlussprüfungen bleiben aktiv.

## Nachweise

- 27 gezielte Tests bestanden, keine übersprungen: 19 vorhandene Abschluss-/Exporttests und 8 neue SMTP-/Outboxtests. PostgreSQL-Funktionen mit synthetischen Daten in PGlite geprüft, einschließlich konkurrierender Claims, begrenzter Wiederholung, unsicherer Ergebnisse, Persistenzfehler und Rechteentzug.
- Sieben HTML-Routenprüfungen erfolgreich, darunter /unterlagen. Produktionsbuild erfolgreich.
- Migration smtp_outbox_v48 erfolgreich angewandt; customer-offboarding als Edge-Version 4 aktiv.
- Reale SMTP-Verbindung, Zertifikatsprüfung und Authentifizierung erfolgreich am 13.10.2026 um 08:38:28 UTC (10:38:28 MESZ). Der geschützte Prüflauf lief in eu-central-1, lieferte HTTP 200 und verified=true. Er verwendet transporter.verify() und versendet keine Nachricht.
- Keine echten Kundenakten ausgelesen und keine Kunden-, Berater- oder Test-E-Mail gesendet.

## Noch offene Abnahme

Eine vom Nutzer ausdrücklich benannte Testadresse ist nötig, um die Annahme einer konkreten Nachricht, die Absenderanzeige, Antwortadresse, Eingang/Spam und die SPF-/DKIM-/DMARC-Ergebnisse im empfangenen Mailkopf zu prüfen. Ein erfolgreicher SMTP-Login belegt diese Zustellung nicht. Danach bleibt die betreute V47-End-to-End-Abnahme mit Testkunden und Testberatern offen. Der vorhandene V47-Bericht dokumentiert weitere Grenzen, insbesondere manuelle Aufbewahrungsprüfung, spätere eigentliche Datenlöschung und visuelle Endgeräteabnahme.

## Quellen (am 13.10.2026 gelesen)

## Ergänzung V49: ausdrücklich beauftragte Testmail

Der Nutzer hat am 13.10.2026 den Versand einer Testmail an info@loewenass.de ausdrücklich bestätigt. Dafür wurde ein durch das bestehende Job-Geheimnis geschützter, auf genau diese Adresse und einen festen neutralen Text begrenzter Testaufruf ergänzt. Keine frei wählbaren Empfänger, keine Kundendaten, keine Anhänge, kein Kundenabschluss. Der feste Outbox-Schlüssel verhindert erneuten Versand desselben akzeptierten Auftrags.

Hetzner hat die Nachricht am 13.10.2026 um 08:51:45 UTC (10:51:45 MESZ) angenommen. HTTP 200, accepted=true; Outbox state=accepted, attempts=1, error_code=null. Message-ID: <la-b75b9c29370932ea8b54017bacd061a9a0cdf43b331ea2de2165690fcdc93938@loewenass.de>. Edge Function Version 5 aktiv. Alle neun SMTP-/Outboxprüfungen einschließlich des neuen Tests für feste Empfänger und Zugriffsschutz sowie der Produktionsbuild erfolgreich. Kein erneuter Zustellversuch ausgelöst.

Der tatsächliche Eingang, die Absenderanzeige und die Mailkopf-Prüfergebnisse sind weiterhin durch den Empfänger zu bestätigen. Die Annahme durch den SMTP-Server wird nicht mit Posteingang oder Lesen gleichgesetzt.

## Referenzen

- https://docs.hetzner.com/de/managed/email/set-up-email-account/setting-up-an-email-account/
- https://supabase.com/docs/guides/functions/limits
- https://nodemailer.com/smtp
- https://nodemailer.com/errors
- https://github.com/nodemailer/nodemailer/blob/master/CHANGELOG.md
