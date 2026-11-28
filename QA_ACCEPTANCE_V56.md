# V56 — Kompakter Löschprozess und lesbare Kundenunterlagen

Stand: 14.10.2026. Bestehende öffentliche App und Frankfurt-Backend. Keine echten Kundenwerte geändert, keine Kunden-/Beratermails durch die Entwicklung versandt.

## Neuer Ablauf

1. Antrag bestätigen; die Unterlagenprüfung öffnet sich direkt. Bei erstmaliger Vorbereitung wird das Paket automatisch erstellt.
2. Ein separates Fenster zeigt die lesbare Übersicht aus dem tatsächlich gespeicherten, hashgeprüften Paket: Kunde, Antragsumfang, Empfänger, Daten und Originaldokumente. Eine zusätzliche ZIP-Prüfung per Download ist möglich, aber nicht mehr Pflicht.
3. Aufbewahrungs-/Löschschritt kurz beschreiben, Prüftermin bestätigen und ein gemeinsames Kontrollkästchen aktivieren. „Bestätigen & E-Mails senden“ protokolliert diese tatsächliche Freigabe und verschickt die bestehenden Kunden-/Beratermails. Keine zusätzliche Eingangs-E-Mail ans Backoffice.
4. Die bestehende Mindestfrist von 24 Stunden nach Versandfreigabe gilt weiter; danach Zugang beenden. Deaktivierung und vollständige Datenlöschung bleiben ausdrücklich getrennt. Der Download bleibt bis zum angezeigten Ablauf verfügbar.

## Vereinfachung und Schutz

- Keine sechs manuell auszufüllenden Dokumentationspunkte. „Verlauf & Notiz“ zeigt die gemeinsame Freigabe und optional zusätzliche Vermerke; automatische Ereignisse sind eingeklappt. Frühere Einträge bleiben unveränderlich erhalten, Berichtigungen erhalten ihren Bezug.
- Eine explizite gemeinsame Freigabe wird mit dem verifizierten Bearbeiter, Datum, konkreter Paket-ID und Paket-Hash gespeichert. Die Datenbank erlaubt den Abschluss über diesen Nachweis nur für dasselbe freigegebene Paket mit beiden Versandannahmen und passender Aufbewahrungsplanung. Bestehende V52-Freigaben bleiben über den bisherigen Prüfpfad verwendbar.
- Notizen und Dokumente werden vollständig übernommen. Keine Textbearbeitung oder Auswahl einzelner Notizen im Export; Backend weist Redaktions-/Ausschlussversuche alter Clients ab. Originalnotizen in TXT/JSON unverändert, Original-PDFs bytegleich. Bei inhaltlichem Klärungsbedarf Versand zurückstellen.
- Keine Quelltextdarstellung im Prüfdialog. Deutsche Feldnamen, Eurobeträge statt Centwerte, formatierte Daten, verständliche Statusangaben. Leere Felder und interne Kennungen stehen nicht in der Leseansicht; vollständige maschinenlesbare Inhalte bleiben im technischen Unterordner erhalten.
- ZIP-Datei UND Hauptordner: „Kundenname – Ihre persönlichen Unterlagen“. UTF-8-Dateiname wird über Content-Disposition übergeben und vom Client übernommen. Die Ordnernamen entfernen Pfad-/Steuerzeichen. Ersatzname nur, wenn kein Kundenname hinterlegt ist.
- Lesbare Hauptdateien: Meine_Daten.pdf, Meine_Daten.txt und Bitte_zuerst_lesen.txt; Originale unter Dokumente; JSON/Prüfnachweise unter Technische_Daten. PDF mit dunkelblauer Kopfzeile, deutschen Abschnitten und Seitenzahlen.
- Terminprüfung kalenderbasiert in Europe/Berlin: morgen bis einschließlich desselben Datums im Folgejahr, Schaltjahre berücksichtigt. „In einem Jahr“ ist vorausgewählt und als Schaltfläche vorhanden. Die Begründung benötigt mindestens zehn Zeichen; unzureichender Text und ungültiges Datum haben getrennte Fehlermeldungen.
- Alte unversandte Pakete: „Lesbare Fassung erstellen“ erzeugt einen neuen Entwurf nach Verwerfen der alten Exportkopie, ohne einen neuen Löschantrag anzulegen. Bereits versandte Pakete werden nicht ersetzt; bestehende Downloadlinks bleiben erhalten. Angefangener Versand behält seine Wiederholungssperren und Idempotenz.

## Verifikation

- 22 Export-/API-/Darstellungstests bestanden: unveränderte Originale, vollständige Notizen, verweigerte Redaktionen, sichere Dateinamen, Kundennamen in ZIP und Hauptordner, echte gespeicherte Paketvorschau, Jahre-/Datumsgrenzen, getrennte Eingabefehler, Autorisierung, Code-Download, getrennte Empfänger und idempotente Mailwiederholung.
- 3 neue SQL-Tests bestanden: gemeinsame Freigabe, Bindung an Paket/Hash/Frist, tatsächlicher Akteur, Browser-/Rollenverweigerung, Jahresgrenze, unveränderliches Journal, Rollback bei Journalfehler. 10 bestehende Dokumentations-/Offboarding-DB-Tests ebenfalls bestanden.
- Migration 20261014093321_compact_offboarding_v56.sql angewendet. scripts/verify-offboarding-v56.sql im laufenden Projekt bestanden und vollständig zurückgerollt. Keine echten Kundendaten gelesen oder verändert; keine Testmails verschickt.
- Sicherheitsberater vor/nach Änderung unverändert, keine neuen Hinweise. Bestehende Hinweise einschließlich deaktiviertem Schutz gegen kompromittierte Passwörter bleiben offen; keine pauschale Sicherheits-/DSGVO-Freigabe.
- Synthetisches PDF mit Vertrags-, Investment-, Nachrichten- und Notizdaten erzeugt und gerendert; zwei Seiten visuell geprüft, kein Überlappen oder Abschneiden. ZIP-Struktur und vollständige Originalzeichen in TXT/JSON geprüft.
- Produktionsbuild erfolgreich. TypeScript meldet ausschließlich die fünf bereits bekannten projektweiten Altbefunde (admin-user-client, consultation-notes und Cloudflare-Typdeklarationen).
- customer-offboarding Version 6 ACTIVE; eigene Auth-Prüfung und Frankfurt-Grenze unverändert. Entfernte Ausgangsquellen stimmten mit lokalem Ausgangsstand überein.

## Verbleibende Nutzerprobe

Kein Browser-QA-Kanal verfügbar. Im bestehenden Testvorgang Seite neu laden → Unterlagen prüfen & versenden → gegebenenfalls Lesbare Fassung erstellen → Lesbarkeit/Notizen/Empfänger prüfen → kurzen Aufbewahrungsschritt und Termin wählen → einmal bestätigen und beide E-Mails senden. Anschließend tatsächlichen Posteingang und Download prüfen. Der Versand wurde während der Entwicklung nicht am echten Testkunden ausgelöst. Die 24-Stunden-Frist wird nicht umgangen.
