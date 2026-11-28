# Löwen Assurance · Rückgabefrist beim VP-Austritt

Bestätigte Entscheidung P06-D03 vom 20.11.2026: Rückgabe am letzten vereinbarten Arbeitstag. Nach rechtlicher Prüfung angenommen: erste Aufforderung am Folgetag, letzte Erinnerung nach sieben Tagen, Hinweis an die Geschäftsführung spätestens nach vierzehn Tagen. Keine täglichen Mahnmails. Kein automatischer Anwaltsauftrag oder pauschale Kostenbelastung.

## Bedienung

Partner-Exit → Austritt → Rückgaben & Zugangssperren. Frist & Versand öffnet eine einzige Bearbeitung: vereinbartes Datum, Rückgabeort, tatsächlich überlassenes Material, nach Zugangssperren weiterhin erreichbare Mailadresse und Vereinbarungsnachweis. Schlüssel kommen aus dem zentralen Bestand. Bestätigung aktiviert die zwei kurzen VP-Mails; ohne Bestätigung bleibt die Automatik aus. Vorhandene Fälle werden nicht nachträglich automatisch aktiviert.

Rückgabevereinbarung & Erinnerungen zeigt Nachweise und Mailstatus sowie Fristverlängerung / Einwand dokumentieren. Beides stoppt den Versand und benötigt eine Begründung; eine Verlängerung zusätzlich ein späteres Datum. Es gibt keinen automatischen Neustart am neuen Termin. Eine bewusst neu bestätigte Vereinbarung startet einen neuen dokumentierten Versandzyklus. Unverändertes Speichern einer aktiven Vereinbarung startet keinen neuen Zyklus.

Ab vierzehn Tagen erscheint bei Admin eine eigene Aufgabe Rückgabe offen · Anwalt einschalten / Prüfung dokumentieren und ein einmaliger Mailhinweis an die aktive Geschäftsführung, die den Austritt erfasst hat. Die Geschäftsführung dokumentiert Ergebnis und weiteres Vorgehen. Das bestätigt weder eine Anwaltsbeauftragung noch eine unberechtigte Rückgabeweigerung. Das Backoffice kann diese Prüfung nicht abschließen. Die normale Austrittsaufgabe bleibt bis zum tatsächlichen Gesamtabschluss erhalten.

## Fristen und Kommunikation

Zentrale Zeitzone Europe/Berlin. Nichtarbeitsfähige Fristenden werden mit dem vorhandenen NRW-Kalender auf den nächsten Werktag verschoben. Erste Aufforderung: tatsächlicher Fristablauf +1; letzte Erinnerung: +7; interne Adminprüfung: +14. Die in den VP-Mails genannte letzte Rückgabefrist liegt bei +14, gegebenenfalls mit Verschiebung auf den nächsten Werktag. Der Adminhinweis unterscheidet diese letzte Frist ausdrücklich vom internen Prüfzeitpunkt. Nach Ausfällen werden überholte Erinnerungsstufen nicht nachträglich gesammelt versendet; es gilt nur die aktuell erreichte Stufe.

Versand stündlich zur Minute 23, während 9–18 Uhr deutscher Ortszeit. Er arbeitet ohne geöffnete CRM-Seite. Vor dem tatsächlichen SMTP-Versuch erneute Prüfung von Frist, Pause, Zyklus, Empfänger, aktuellem Schlüssel-/Rückgabestand und Gesamtabschluss. Eine bereits übergebene Mail kann nicht zurückgerufen werden. Tatsächliche vollständige Rückgabe stoppt weitere Erinnerungen, auch wenn externe Zugänge oder Betreuungszuordnung noch offen sind.

Mailserverannahme ist kein Zugangsnachweis. Bei Streit Zugang und bestehende VP-/Überlassungsvereinbarung gesondert prüfen; insbesondere können Handelsvertreter Zurückbehaltungsrechte an bestimmten Unterlagen haben. Offizielle Grundlagen: §§ 985/986, 286, 130, 193 BGB und § 88a HGB. Der Text ersetzt keine Prüfung des tatsächlichen Vertrags und Sachverhalts.

## Technik und Nachvollziehbarkeit

Neue Felder in private.la_vp_handovers_v143 sind durch den vorhandenen Geschäftsdaten-Trigger mit tatsächlichem menschlichem Bearbeiter und geänderten Feldnamen abgedeckt. Keine Rohwerte von Begründungen, E-Mailadressen oder Texten im Betriebstagebuch. Technische Versandzuordnungen private.la_vp_return_delivery_v151 und SMTP-Outbox bleiben vom Geschäftsjournal ausgenommen. Kein Release- oder DDL-Eintrag.

Öffentlicher Staff-RPC la_vp_exit_v151 ist SECURITY INVOKER; private Umsetzung prüft aktive Admin-/Backoffice-Rolle, tatsächliche CRM-Sitzung und persönliche PIN. Worker-RPC la_vp_return_worker_v151 nur für service_role plus zweckgebundenen Scheduler-Nachweis; kein frei nutzbarer Mailversand. Absender, kurze Texte, Empfänger und Idempotenzschlüssel kommen aus Postgres. Der Scheduler-Nachweis wird ausschließlich serverseitig aus dem bereits vorhandenen, geschützten Jobnachweis abgeleitet, nicht im Code oder Browser hinterlegt. RLS und fehlende direkte Tabellenrechte schützen Geschäftsfelder und technische Versanddaten.

Vorhandener SMTP-Outboxmechanismus verhindert Dopplungen. Nur ausdrücklich abgewiesene Versuche sind bis zu drei Mal wiederholbar. Bei unklarem SMTP-Ergebnis kein automatischer erneuter Versand. Bereits gespeicherte Nachricht und Empfänger bleiben eingefroren. Frühere Zyklen bleiben technisch nachvollziehbar.

## Abnahme

Verhalten wird mit isolierter Postgres-Testdatenbank und simuliertem SMTP geprüft. Keine produktiven VP-Austritte, keine echten Rückgabeaufforderungen oder Testmails erzeugen. Praktische Rollen-/Empfangsabnahme bleibt gesondert offen. Online-Einweisung und Handbuchquellen aktualisieren; Rollen-PDFs werden in diesem Schritt nicht neu erzeugt.

Native Abnahme am 20.11.2026: Migration 20261120155533, Versanddienst vp-exit-reminders Version 1 ACTIVE. Alle drei vom Provider zurückgegebenen Laufzeitdateien stimmen bytegleich mit der Quelle überein; fixierte Importversionen im deno.json. Scheduler loewenass-vp-return-v151 aktiv, stündlich Minute 23. Authentifizierter Leerlauf über pg_net (Anfrage 58596) liefert HTTP 200 mit accepted=0, stopped=0 und unconfirmed=0. Null produktive Austritte und Zustelljobs. Rechte, RLS und Geschäftsjournaltrigger geprüft. WARN-Anzahlen unverändert; zusätzlicher INFO-Hinweis für die absichtlich nur über geschützte APIs erreichbare private technische Tabelle. Health ohne Befund.

38 gezielte neue und bestehende Prüfungen ohne ausgelassene Tests bestanden; alle Übergabe-/Austrittstests verwenden auch die aktuelle Migration. TypeScript, Handbuch-Python-Syntax und Diff-Prüfung erfolgreich. Produktionstest nur mit leerem Scheduler, kein tatsächlicher Empfangstest.

Veröffentlicht als Website-Version 150 am 20.11.2026, Quellstand 48fad1ab2fac1601b86d032fa3580df92b601054. Native Veröffentlichung appgdep_6b006e442a0481918bcec745925048d5 erfolgreich; Runtime-Revision 2 erhalten. Produktionsbuild erfolgreich. Private Rollenansicht mittels serverseitiger Renderprüfungen getestet; keine echte Admin-/Backoffice-Browseranmeldung oder produktive Empfangsprobe ausgeführt.
