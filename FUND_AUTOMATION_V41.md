# LöwenAss – monatliche Fondsautomatik (V41)

Stand: 15.09.2026. Bestehende App https://pillig-koeln.de. Sites-Projekt `appgprj_6a9218d5b4a48191a399a1eeb9c7fd11`. Supabase-Projekt `bmsxecqzhfiazbcvcpgz`.

## Betriebsablauf

1. Die geplante Quellenprüfung läuft am 1. eines Monats, morgens in Europe/Berlin, erstmals 01.10.2026. Sie recherchiert ausschließlich öffentliche Fondsdaten für den **abgeschlossenen Vormonat**. Sie erhält keine Kundendaten und benötigt keinen Supabase-Secret-Key.
2. Sie veröffentlicht ein geprüftes, kleines JSON-Kurspaket im bestehenden Site-Projekt: `public/fund-import/latest.json`. Frühere veröffentlichte Pakete zusätzlich in `public/fund-import/history/YYYY-MM.json` unverändert aufbewahren. Paket und Quellen sind öffentliche Marktdaten.
3. Nach einmaliger Aktivierung der V41-SQL liest ein privater Supabase-Cronjob das unveränderliche Paket unter `https://pillig-koeln.de/fund-import/history/YYYY-MM.json` mit pg_net. Kein öffentlicher Schreib-Endpunkt, keine fremde Input-URL, keine Zugangsdaten im Feed. Ein Abruf und dessen Verarbeitung laufen zeitversetzt nach Commit. Der Job prüft zur Minute 5/10 und holt fehlende Monate ab September 2026 nacheinander nach; nach erfolgreichem Monatsabschluss gibt es bis zum nächsten Monat keine weiteren HTTP-Abrufe.
4. Der Datenbankimport prüft ISIN, Anteilsklassenwährung, Kursdatum, ECB-Wechselkurs, Quellen und Auffälligkeiten. Die vier Kurse und die Fortschreibungen werden gemeinsam in einer Transaktion übernommen. Ein abgeschlossener Monat kann nicht doppelt angewendet werden.
5. Ein Fehler lässt Kundenwerte unverändert. Status unter Administration → Investments → **Fondswerte & Automatik**. Skips wegen fehlender individueller Ausgangsdaten werden gezählt; diese Konten benötigen einen geprüften, aktuellen Abrechnungsstand in der Kundenverwaltung.

Die Zeitplanung der Quellenprüfung und der Datenbankjob sind zwei getrennte Komponenten. Veröffentlichung der App führt die SQL nicht aus. Die V41-SQL muss einmalig als neue Query mit Rolle postgres ausgeführt werden; nichts Altes löschen. Live-Abruf/Import ist erst danach aktiviert. Ein erster kompletter Produktivlauf lässt sich erst mit dem fertigen September-Monatsstand Anfang Oktober bestätigen.

Technische Grundlage: [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net).

## Verbindliche Fondsauswahl

| ISIN | Bezeichnung | Anteilsklasse / NAV-Währung |
| --- | --- | --- |
| LU0099574567 | Fidelity Global Technology | A (EUR), EUR; Ausschüttungen ausdrücklich prüfen |
| LU0122379950 | BGF World Healthscience | A2 **USD** |
| LU0172157280 | BGF World Mining | A2 EUR |
| IE00BGV5VN51 | Xtrackers Artificial Intelligence & Big Data | 1C, **USD** |

Keine frühere institutionelle I-/I2-Klasse einsetzen. Die EUR-Handelsnotierung eines ETFs ist kein USD-NAV. Die ISIN bleibt identisch; Umrechnung ist ein separater Schritt. **Keine laufenden Fondsgebühren erneut von publizierten NAVs abziehen.**

## Quellenrecherche für jede Ausführung

- Mit Fondsweb nach der exakten ISIN und dem historischen NAV am letzten veröffentlichten Bewertungstag des abgeschlossenen Monats suchen. Originaldatum beibehalten (Wochenende/Feiertag); maximal sieben Kalendertage vor Monatsende. Keine Such-Snippets allein als Kursnachweis verwenden, die tatsächliche Seite/Datei lesen.
- Bevorzugt den Fondsanbieter als Primärquelle prüfen: Fidelity (https://partner.fidelity.de/ bzw. https://www.fidelity.lu/), BlackRock und DWS. Bei unklaren Daten mit einer zweiten Quelle abgleichen. Keine Annahme aufgrund ähnlicher Produktnamen.
- Geprüfter Einstieg für Healthscience: https://www.blackrock.com/sg/en/products/229338/bgf-world-healthscience-fund-a2-usd – Historical NAVs / Preisverlauf, ISIN auf derselben Produktseite prüfen. Offizielles KID: https://www.blackrock.com/lu/individual/literature/kiid/eu-priips-bgf-world-healthscience-fund-class-a2-usd-lu0122379950-en.pdf
- DWS: https://etf.dws.com/en-gb/IE00BGV5VN51-artificial-intelligence-big-data-ucits-etf-1c/ – NAV in USD, **keinen Börsenkurs** übernehmen. Bei fehlenden historischen NAVs andere zugängliche offizielle Dokumente suchen; nicht raten.
- USD/EUR: https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html oder ECB Data Portal. Einheit **USD pro 1 EUR**. Je USD-Fonds zum NAV-Datum den ECB-Kurs dieses Tages oder letzten vorhergehenden Banktags nutzen (maximal fünf Tage Abstand). EUR-Wert = USD-NAV / USD-pro-EUR.
- Ausschüttungen, Splits und Anteilsklassenwechsel für den gesamten Monat prüfen. V41 verarbeitet nur Monate ohne solche Maßnahmen automatisch. Bei einer Maßnahme oder unklarer Datenlage keine `ready`-Datei veröffentlichen und keine Zahlung/Steuer erfinden. Die nötige Anpassung und Quellen melden. Auch Bewegungen über 35 % stoppen serverseitig zur Prüfung.
- Nicht angekündigte, künftige oder nur geschätzte Monatsendpreise verwenden. Nicht den Kurs vom 1. in den Vormonat umdatieren. Erst ab Oktober 2026 September schließen. Historische September-11-Werte sind **kein** September-Monatsabschluss.

## Paketformat

`schema_version: 1`, `status: "ready"`, `month_end: "YYYY-MM-DD"` (Kalendermonatsende), `verified_at` (ISO-Zeitpunkt), genau vier Elemente in `quotes`.

Jeder Kurs enthält: `isin`, `currency` (`EUR` oder `USD` wie oben), `unit_price` (positive JSON-Zahl in Originalwährung), `quote_date` (tatsächlicher NAV-Tag), `source_url` (konkrete gelesene HTTPS-Quelle), `corporate_actions_checked: true`, `corporate_actions: "none"`. Nachweise zur Kapitalmaßnahmenprüfung als `corporate_action_source_url` und kurze `verification_note` festhalten. Optional `verification_url` für die zweite Quelle. Ein USD-Kurs enthält zusätzlich `fx: {usd_per_eur: Zahl, date: "YYYY-MM-DD", source_url: "https://...ecb.europa.eu/..."}`.

Keine frei erfundenen Beispielpreise ins Produktivpaket kopieren. `pending` ist eine ausdrücklich leere Datei mit `month_end: null` und `quotes: []`; sie wird nicht verbucht. Wenn schon ein früheres geprüftes Paket existiert, dieses bei einer gescheiterten Recherche erhalten und das Problem melden.

## Durchführung durch die geplante Aufgabe

1. Sites-Building und Hosting-Skills verwenden. Aktuellen Site-Stand nativ lesen, neuesten Quellstand wiederherstellen. Bestehende Änderungen anderer Arbeit nicht überschreiben; bei Bedarf einen sauberen isolierten Git-Worktree verwenden.
2. Nur öffentliche Markt-/FX-Daten recherchieren. Keine Benutzerkonten, privaten Verträge, E-Mails, Datenbank-Secrets oder Dokumente abrufen. Vorhandene Rollen und Datenbankstruktur nicht ändern.
3. Im öffentlichen Kursarchiv ab September 2026 fehlende abgeschlossene Monate chronologisch recherchieren. Jedes vollständige Monatspaket validieren: `node scripts/validate-fund-manifest.mjs public/fund-import/latest.json`. Erst wenn alle Prüfungen erfolgreich sind, identische Kopie nach `public/fund-import/history/YYYY-MM.json` schreiben. Bereits abgeschlossene Monate nicht nachträglich abändern. `latest.json` enthält den jüngsten vollständig geprüften Stand; bei fehlendem Nachweis bleiben vorhandene Pakete unverändert.
4. Änderungen begrenzen auf diese zwei Kursdateien und einen kurzen Recherchevermerk in `fund-import-notes/YYYY-MM.md` mit konkreten Quellen/Datumsnachweisen. Keine App-Neugestaltung, keine neuen Tabellen, keine Preisänderung durch freie Schätzung.
5. Sites-Ausführungsprofil konfigurieren, bestehenden Build prüfen, Änderungen in den vorhandenen Git-Quellstand committen/pushen, neue Version speichern und **im selben öffentlichen Site-Projekt** veröffentlichen. Erst nach terminal erfolgreicher Veröffentlichung als veröffentlicht melden. Die SQL-Anwendung nicht behaupten, solange kein belegter Status vorliegt.
6. Kurz berichten: Bewertungsmonat, tatsächliche Quellstichtage, Veröffentlichung erfolgreich oder genaue fehlende Information. Bei nicht erreichbarer Quelle oder unklarem NAV Paket nicht freigeben. Kein Kundenstand, kein personenbezogener Datensatz gehört in diesen Bericht.

## Beitragsänderungen und Kundenansicht

- Kunden sehen Zielbild, Zielbetrag, Fortschritt und Gesamtentwicklung. Einzelne Fondsanteilspreise/Wechselkurse werden nicht geladen/angezeigt; Fondsnamen und Aufteilung bleiben aufklappbar. Kosten-/Steuerübersicht bleibt aufklappbar.
- **Ziel & Bild** öffnet nur vier Bilder und den Zielbetrag. Vorhandene Originalbilder, keine Neugenerierung. Fremde Ziele und Finanzangaben sind serverseitig geschützt.
- **Kundenverwaltung → Kunde → Investments → Beitragsverlauf & Änderungen**: Admin/Backoffice trägt Betrag, Zahlungsweise und erste Zahlung ab Datum ein. 0 € ist eine Beitragspause. Ein neuer Abschnitt ersetzt den bisherigen ab diesem Datum; zwischenzeitliche alte Fälligkeiten werden nicht doppelt angesetzt. Eine Änderung mitten im Monat kann bewusst eine zusätzliche Fälligkeit bedeuten; das Feld nennt deshalb die **erste Zahlung**.
- Originalplan und Änderungen bleiben erhalten. Geschlossene/bereits bewertete Zeiträume können auf diesem Weg nicht rückwirkend überschrieben werden. Eine Rückkorrektur muss mit einer Abrechnung geprüft werden. Aktuelle Monatsäquivalente werden nach der Bewertung aktualisiert; künftige Zielzeiten bleiben Schätzungen.
- Die Entwicklung setzt Beiträge als gezahlt an; es gibt keinen Bankabruf. Ein vorhandener Abrechnungswert hat beim Import Vorrang, sonst können Einzahlungen nach dem Zahlungsplan angenommen werden. Ein verlässliches Anfangsguthaben samt Datum und passende EUR-Ausgangskurse bleiben nötig.
- Die automatische Kursfortschreibung gilt für aktive fondsgebundene Versicherungen mit `valuation_mode=funds`. Depot, Bausparer, Altersvorsorgedepot und sonstige Anlagen bleiben bei den bisherigen Abrechnungswerten; der Beitragsverlauf kann auch dort gepflegt werden. Keine pauschalen Policenkosten auf andere Anlagearten anwenden.
- Das Monatsmodell verwendet gewichtete EUR-NAV-Veränderungen. Neue Beiträge erhalten eine zeitanteilige Monatsrendite; die ursprüngliche Abschlusskostenbasis ändert sich durch einen neuen Zahlungsplan nicht automatisch. Kein Ersatz für die exakte Anzahl tatsächlich abgerechneter Fondsanteile.

## Noch gemeinsam zu prüfen

Einmalige V41-Aktivierung, Statusanzeige, eigener/fremder Kundenzugriff, Zielbild speichern, Beitragsänderung mit Datum, erster echter Monatsimport. Danach die bisherige Reihenfolge fortführen: Investmentvertrag und Kundenansicht vollständig testen, Sicherheitsprüfung, Kosten-/Steuermodell, verbleibende Empfehlungs-/Mandats-/Löschprozesse und Backoffice-Leitfaden. Bestätigte frühere Ergebnisse nicht erneut aufrollen.

## Manuelle Quellenprüfung per Klick (V73, 02.11.2026)

- App: Admin/Backoffice → Investments → Fondswerte & Automatik → **Fondsprüfung anfordern**. Der Button ruft ausschließlich `la_fund_review_v73(true)` auf. Keine Preiseingabe oder ungeprüfte Freigabe. Status und Quellenbefund erscheinen an derselben Stelle; Aktualisierung jede Minute oder über Prüfstatus aktualisieren.
- Übernahme der Anforderungen durch die bestehende ChatGPT-Aufgabe stündlich (technische Verzögerungen möglich). Ohne Anforderung wird nur die technische Steuerung geprüft. Reguläre Quellenprüfung weiterhin einmal monatlich ab dem 1. um 08:00 Europe/Berlin; ausgefallene Monatsausführung wird beim nächsten Lauf nachgeholt. Neue Funktionalität ist zusätzlich zum bestehenden privaten V41-Importjob.
- Geschützte Steuerung: `private.la_fund_review_control_v73` enthält nur Betriebsmetadaten; keine Namen, Kunden-IDs, Verträge, E-Mails, Tokens für externe Dienste oder Kurse. Ein laufender/geplanter Auftrag ist global eindeutig; nach Abschluss 15 Minuten Mindestabstand für neue Anforderungen. Die zeitlich begrenzte interne Lease ist nicht im Browserstatus sichtbar.
- Worker: über den autorisierten Supabase-Connector ausschließlich `select private.la_fund_review_worker_v73('claim');` ausführen. `claimed=false` beendet den Lauf sofort und ohne Benachrichtigung. `claimed=true` liefert den vorübergehenden token und month_end. Alle vorstehenden Quellenregeln vollständig ausführen, anschließend mit `private.la_fund_review_worker_v73('finish', token, result, note)` abschließen. published nur bei nachweislichem geprüften Kurspaket für den Zielmonat, blocked bei Quellenlücken, failed bei technischem Fehler. Eine veröffentlichte Quellennotiz ist kein Kurs-Erfolg. Keine Kundenwerte direkt schreiben. Nach 90 Minuten ist eine verlassene Lease wieder übernehmbar; ein alter Worker kann den neuen Auftrag nicht abschließen.
- Chat: Die anklickbare Auswahl „Fondsprüfung anfordern“ ist eine Chat-Aktion. Beim Anklicken über den autorisierten Wartungszugang denselben Auftrag einreihen: nur wenn kein Auftrag queued/running ist und die letzte Anforderung mindestens 15 Minuten zurückliegt, die Steuerzeile auf queued setzen, requested_at=now(), result_note=null und target_month auf das letzte abgeschlossene Monatsende setzen. Bestehenden Auftrag nicht ersetzen und keine Kundenidentität imitieren. „Prüfstatus anzeigen“ liest ausschließlich enabled/state/target_month/requested_at/checked_at/result_note/worker_seen_at aus der technischen Steuerung. Danach Status verständlich berichten. Die Aufgabe bleibt als dauerhaft gewünschte Monatsautomatik aktiv.
- Ein November-Abschluss ist erst nach dem 30.11.2026 möglich. Anfang November wird Oktober erneut geprüft; September bleibt unveränderlich. Die Prüfanforderung garantiert keine Freigabe bei fehlenden Nachweisen.
