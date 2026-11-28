# Partner-Exit: Kontaktaufgabe automatisch beim neuen VP

Nach drei neu dokumentierten, tatsächlich erfolglosen Kontaktversuchen von Backoffice oder Admin übernimmt der bereits zugeordnete neue VP automatisch die weitere Kundeninformation. Dafür wird keine zusätzliche Entscheidung oder Eskalationsaufgabe an die Geschäftsführung erzeugt. Nach jedem Versuch entsteht eine Wiedervorlage für den nächsten NRW-Arbeitstag. Die Kundenzuordnung bleibt bestehen; nur die Kontaktaufgabe wechselt. Die Kundeninformation bleibt offen, bis ein tatsächlicher Kontakt bestätigt oder eine Service-E-Mail vom Mailserver angenommen wurde.

Drei eindeutige tatsächliche erfolglose Kontakte mit Datum, Kontaktweg und Notiz; idempotente Übermittlung, Versionsprüfung und aktuelle Beraterzuordnung. Kein historischer Zähler-Backfill. Schlanker Einzelauftrag im Arbeitskorb, an bestehenden Teamrechten sowie aktiver CRM-Sitzung/PIN geprüft. Öffentliches staff-only Partner-Exit bleibt für VP gesperrt. Kein automatisches Informiert-Häkchen und kein neuer Adminentscheidungsauftrag.

Geschäftstabelle la_handover_contacts_v155 mit RLS, ohne direkte Clientrechte und mit Journaltrigger. Protokolliert Feldnamen und tatsächliche Person, keine Rohnotizen. Die bestehenden E-Mail-/Newsletterwege und deren Einwilligungen bleiben getrennt.

## Nachweise

92 relevante Prüfungen bestanden, keine übersprungen. 68 vorhandene Prüfungen liefen mit vollständigem Schema bis v155; zusätzliche Tests prüfen Zuständigkeitswechsel, drei tatsächliche Versuche, idempotente Wiederholung, Stale-Write-Schutz, Einzelkundenrechte, Sperrung, Zuordnungswechsel, keine Admin-Entscheidungsaufgabe und tatsächliche Kontaktbestätigung. TypeScript, Handbuchsyntax, diff-Prüfung und Produktionsbuild bestanden. Neue Kontakte verwenden heutiges Datum und einen eigenen Vermerk; der bisherige Vermerk bleibt als Kontext sichtbar.

Native Migration 20261122141936. Tabelle mit RLS und Geschäftsjournaltrigger, keine direkten Clientrechte. Keine zusätzlichen Sicherheitswarnkategorien. Keine produktiven Kontakte oder Mails für Tests angelegt. Website-Version 154, Commit 93472ccbca08009074a33bf9c06e0ba8122e75c2, Deployment appgdep_6b02fad79274819182e5935089a84f94 erfolgreich am 22.11.2026 14:23:36 UTC; Runtime-Revision 2 unverändert. Veröffentlichten CRM-Arbeitskorbeinstieg geprüft; private Rollen-/Browserabnahme bleibt offen.
