# Löwen Assurance · Kundeninformation nach Partner-Exit

P06-D05 am 20.11.2026 bestätigt. Backoffice informiert die Kunden nach der endgültigen Beraterzuordnung persönlich und dokumentiert die tatsächlich erfolgte Information.

## Bedienung

Partner-Exit → bestehenden Exit wählen → Kunden informieren. Diese Arbeitsfläche folgt der endgültigen Kunden-/Teamübergabe und liegt vor dem Gesamtabschluss. Acht Abschnitte insgesamt; der bestehende Bereich erhält keinen zusätzlichen Navigationspunkt.

Die Liste entsteht atomar aus den bei der bestätigten Übernahme tatsächlich geänderten Kunden-Zuordnungen. Sie zählt die informierten Kunden und zeigt aktuelle Ansprechpartner, Status sowie vorhandene Nachweise. Keine automatische Kundenmail, kein Sammelversand und keine persönliche Bestätigung aus der bloßen Aktualisierung der Kontaktkarte.

Kontakt dokumentieren: tatsächliches Datum, Kontaktweg und kurze Notiz. Persönlich informiert verlangt eine ausdrückliche Bestätigung der erfolgten Information. Möglich sind Telefon, persönliches Gespräch, Video, individuelle E-Mail oder persönlicher Brief. Ein erfolgloser Kontaktversuch bleibt offen; es wird keine erfolgreiche Information erfunden. Wieder offen erlaubt die Korrektur mit Begründung.

Nachweise speichern den tatsächlich handelnden Admin oder das Backoffice. Das Datum darf nicht vor der aktuellen Beraterzuordnung oder in der Zukunft liegen. Die Maske prüft Änderungen anhand der Nachweisrevision und des aktuellen Ansprechpartners. Wechselt die Zuordnung vor dem gesamten Exit-Abschluss erneut, wird der Pflichtpunkt erneut offen. Bereits geschlossene historische Exits werden durch einen späteren unabhängigen Wechsel nicht geöffnet; dort wird der damals dokumentierte Ansprechpartner angezeigt. Die Bearbeitung abgeschlossener Nachweise setzt das ausdrückliche Wiederöffnen durch Admin voraus.

## Aufgaben und Abschluss

Eine eigene Aufgabe Kunden über neuen VP informieren liegt bei der im Exit benannten vorläufigen Backoffice-Zuständigkeit. Admin/BO bearbeiten und dokumentieren im selben Bestand. Nach allen erforderlichen Informationen verschwindet die Aufgabe aus offenen Aufgaben; der Nachweis bleibt erhalten. Der gesamte Exit-Abschluss ist serverseitig bis zur Erledigung gesperrt. Kunden ohne tatsächlich geänderte Zuordnung erhalten keinen erfundenen Pflichtpunkt. Eine Kontaktfrist ist noch nicht vereinbart; keine fiktive Fälligkeit gesetzt.

## Daten und Schutz

Neue private Geschäftstabelle la_handover_customer_info_v153 mit RLS, ohne direkte App-/Anon-/service_role-Tabellenrechte. Die vorhandene öffentliche Übergabe-API bleibt SECURITY INVOKER; private Umsetzung prüft aktive Admin-/Backoffice-Rolle, persönliche PIN und tatsächliche CRM-Sitzung. Keine Customer-/VP-Schreibfreigabe.

Audittrigger la_business_audit_v95 bindet die neue Tabelle ausdrücklich ein. Tatsächliche Person und geänderte Feldnamen im Betriebstagebuch, keine Rohnotizen oder Mailadressen im Journal. Technische Veröffentlichungen erzeugen keine Geschäftseinträge. Nachweise sind mit Kunde und Exit verknüpft; der bestehende tatsächliche Profil-Löschprozess kann sie über die Kunden-Fremdschlüsselbindung entfernen. Keine doppelte Kontaktstammdatenablage.

## Abnahme

Isolierte Postgres- und UI-Tests für tatsächlich geänderten Bestand, unabhängige Neuzuordnung, idempotente Übernahme, erfolglosen Versuch, vollständigen Nachweis, Datums-/Bestätigungsregeln, Revisionen, geänderten Ansprechpartner, stabile Abschlussgeschichte, Rollen/PIN, Arbeitskorb und Journal. Keine produktiven Kundenfälle oder Nachrichten für Tests. Praktische Rollen-/Browserabnahme gesondert offen. Handbuchquellen und Online-Hilfe werden nachgeführt, Rollen-PDFs nicht neu erzeugt.

Native Abnahme am 20.11.2026: Migration 20261120165539 aktiv. Neue Tabelle mit RLS und ohne direkte App-/Anon-Rechte, öffentliche API weiterhin SECURITY INVOKER, kein Anon-Aufruf und keine exponierten privaten Schreibhelfer. Geschäftsjournaltrigger aktiv. Null produktive Austritte und Kundeninformationsnachweise. Sicherheits-WARN-Anzahlen unverändert; erwarteter weiterer INFO-Hinweis für ausschließlich durch geschützte APIs erreichbare private Tabelle (62 auf 63); Health ohne Befund. Alle 59 gezielten neuen und bestehenden Prüfungen ohne ausgelassene Tests sowie TypeScript, Handbuchsyntax und Diff-Prüfung erfolgreich.

Veröffentlicht am 20.11.2026 als Website-Version 152, Quellstand 0f9902c8f735cd17579612f597db2124038e96a0. Native Veröffentlichung appgdep_6b007bf46df081918ea31ed0a9fc652d erfolgreich; Runtime-Revision 2 erhalten. Produktionsbuild erfolgreich. Keine tatsächliche Admin-/Backoffice-Browseranmeldung oder produktive Kundeninformation als Test ausgeführt.
