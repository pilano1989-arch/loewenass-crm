# V59 — Aufbewahrung und Wiedervorlage

Stand: 14.10.2026. Bestehendes Projekt und öffentliche Zielgruppe beibehalten.

## Umfang
- Nur aktive Admin-/Backoffice-Konten lesen und bearbeiten die neue Aufgabenliste.
- Backoffice-Adresse vom Auftraggeber ausdrücklich bestätigt: backoffice@loewenass.de.
- Geschützter Paketdownload nach Benutzer- und Rollenprüfung; keine Kundendossiers/Downloadtokens in Backoffice-Mails.
- Serverablage wird persönlich bestätigt. Keine Verbindung zum Unternehmensserver eingerichtet, keine automatische Dateiablage oder Dateilöschung behauptet.
- Separate Fristen je Datenart, Rechtsgrundlage/Fristbeginn, Ablageorte, Verantwortlicher; Prüftermin bleibt vom Löschtermin getrennt.
- Abschluss bindet Namen/ID des aktuell angemeldeten Mitarbeiters und Datenbankzeit. Unveränderlicher Verlauf und Betriebstagebuch; optimistische Versionierung und idempotente Operationen.
- Offene Hindernisse einschließlich Sicherungskopien bleiben mit begründetem Prüftermin offen.
- Cron alle 15 Minuten; Vorwarnung 7 Tage, Fälligkeit, danach wöchentlich. Versandbeleg bedeutet SMTP-Annahme, keinen Posteingangsnachweis. Unklarer Versand wird blockiert und sichtbar gemacht.
- Bestehende freigegebene Pakete werden als zu prüfende Aufgaben erfasst, ohne alte Prüftermine als gesetzliche Löschtermine umzudeuten.
- Alte Kundentexte/SMTP-Wiederholungen und laufende 24h-Zugangssperren unverändert.

## Nachweise
- 9 neue Tests bestanden (5 echte PostgreSQL/PGlite-Migrationsfälle + 4 Handler/Versandfälle), ohne übersprungene Tests.
- 40 Regressionstests bestanden: V56/V57/V58, Datenbank V57, SMTP V48, 7 gerenderte öffentliche Routen.
- Finaler Produktionsbuild erfolgreich; gerenderte Routen nach finalem Build erneut geprüft.
- Live-Migration erfolgreich angewendet. scripts/verify-retention-v59.sql erfolgreich mit ausschließlich synthetischen Datensätzen und vollständigem Rollback, ohne E-Mails.
- Edge customer-offboarding v9 ACTIVE, SHA f67ad1da663588018aec5a165f1b3f4ce6875a0d46d0d0566ae2d49b91f4cddf.
- Sicherheitsberater unverändert: 3 Info RLS ohne Policy; 1 pg_net public; 1 anonyme und 18 authentifizierte bestehende SECURITY-DEFINER-Warnungen; 1 deaktivierter Passwort-Leak-Schutz. Keine neuen Warnungen.
- TypeScript weiterhin 5 bekannte Vorbefunde außerhalb dieser Änderung (admin-user-client, consultation-notes, Cloudflare-Typen). Neue Dateien ohne weitere Typfehler.
- Kein interaktiver Browser-Rollentest durchgeführt. Menschliche Prüfung der Serverablage und späteren Löschbestätigung bleibt offen.

## Noch fachlich zu vervollständigen
GmbH-Pflichtangaben in Mailfußzeile; tatsächlicher Vermittlerstatus/Erlaubnisse und kategorieweise Aufbewahrungsmatrix; Server, Berechtigungen, Kopien und Backup-Löschung/Wiederherstellung; eigene Aufbewahrungsdauer der Nachweise; geltendes QM-Handbuch, Verantwortliche und Vertretung. ISO-Konformität/Zertifizierung und abschließende Rechtsfreigabe sind damit nicht bescheinigt.
Supabase-Auth-Templates der Selbstregistrierung/Passwort- und E-Mail-Änderung sind separat zu prüfen; keine Konfiguration ohne tatsächlichen Inhalt behauptet.

## Betrieb
1. Kundenverwaltung → Löschanträge → Aufbewahrung & Wiedervorlagen öffnen.
2. Serverablage: Paket herunterladen, erforderlichen Umfang ablegen und prüfen, Referenz und Vermerk bestätigen.
3. Frist & Umfang: je Datenart begründeten Prüf-/Löschtermin und Verantwortlichen erfassen.
4. Bei Fälligkeit: alle erfassten Orte tatsächlich bereinigen; anschließend zwei Bestätigungen und Nachweisreferenz speichern. Bei Hindernissen Klärung offenhalten.
5. E-Mail-Aufträge und Laufzeitstatus in derselben Ansicht kontrollieren. Blockierte SMTP-Aufträge nicht blind zurücksetzen; vorhandenes Versandjournal prüfen.

Vorlagenversion 59 für bereits angelegte Mailaufträge unverändert erhalten. Spätere Textänderungen benötigen eine neue Version, damit SMTP-Idempotenz gewahrt bleibt.
