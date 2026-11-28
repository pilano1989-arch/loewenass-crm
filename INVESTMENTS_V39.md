# Investments – V39-Speicherung, V40 vereinfachte Bedienung

Stand: 15.09.2026. Bestehende Site und Supabase-Projekt werden weiterverwendet.

## Aktivierung

Die verbindliche, wiederholbare Erweiterung ist `public/updates/LoewenAss_V39_Investment_Speicherung.sql`.
Im bestehenden Supabase-Projekt als **neue Query mit Rolle postgres** vollständig ausführen. Nichts löschen.
Erwartetes Ergebnis: `loewenass_v39_investments_erfolgreich`, `saving_ready=true`, `contract_import_ready=true`, `investment_types=5`.
Danach App neu laden oder beim Hinweis „Erneut prüfen“ wählen.
Die Migration wird beim Veröffentlichen der Site nicht automatisch in Supabase ausgeführt.

## Befund und Änderung

Der vorherige Client sendete `model_tax_rate_pct`, das im V15-Grundschema fehlt und erst V31 ergänzt. Dies lässt sich mit der echten V15-Tabellendefinition als Fehler 42703 reproduzieren. Ob genau dies die Ursache des konkreten Live-Fehlers war, ist mangels authentifiziertem Datenbankzugriff nicht belegt; die alte Oberfläche zeigte keine Fehlereinzelheiten. V39 ergänzt das Feld idempotent und prüft vor dem Öffnen des Formulars die erforderliche Speicherfunktion.

Die neue SECURITY-INVOKER-Funktion speichert Vertrag, Investment, Fondsaufteilung und Bewertungsstand in einer Transaktion unter den bestehenden RLS-Regeln. Fehler rollen alles zurück. Eine wiederverwendete Vorgangs-ID verhindert Duplikate nach verlorener HTTP-Antwort. Fehlermeldungen zeigen nutzbare Hinweise/Fehlercodes und behalten die Formulareingaben; es werden keine vertraulichen Datenbankdetails ausgegeben. Ersteller bleibt bei Bearbeitung erhalten. Vorhandene Änderungs- und Benachrichtigungstrigger bleiben aktiv.

## Bedienung ab V40

Kundenverwaltung → Kunde → Investments (für Kunden: Investmentrechner).

- Zwei getrennte Ansichten: **Laufende Verträge & Investments** und **Neue Anlage berechnen**. Dies ersetzt auf ausdrücklichen Kundenwunsch den langen gemeinsamen Dialog zur Neuanlage. Neue reale Verträge werden weiterhin im Reiter Verträge angelegt.
- Laufenden Vertrag übernehmen: Nur aktive Verträge werden zur neuen Übernahme angeboten. Bereits verknüpfte Verträge öffnen das zugehörige Investment zur Bearbeitung. Wenn genau ein noch nicht verknüpfter laufender Vertrag vorhanden ist, werden dessen Angaben vorausgewählt.
- Im Vordergrund: Beitrag je Zahlung, Zahlungsweise, optionale Einmalzahlung, Beginn und Ablauf. Laufzeit und geplante Beitragssumme werden aus den Zahlungsterminen berechnet. Die aus einem Vertrag bekannte Kostenbasis bleibt vorrangig erhalten. Anpassungen der Investmentplanung werden in investment_accounts.product_details gespeichert; der eigentliche Versicherungsvertrag wird dadurch nicht geändert.
- Bekannte tatsächliche Guthaben, eigene Einzahlungen und Bewertungsstichtage werden übernommen. Nur fehlende Werte öffnen den Abschnitt Bestandswerte automatisch. Tatsächliche Einzahlungen werden niemals aus der Laufzeit errechnet. Spätere Bestandsänderungen bleiben unter den bisherigen Berechtigungen und Stichtagsprüfungen.
- Fondsaufteilung, Kosten-/Steuer-/Tarifdetails und persönliches Ziel sind aufklappbar. Ein gespeichertes Geburtsdatum berechnet das Auszahlungsalter. Ein anfangs vorgeschlagener Zielbetrag entspricht der geplanten Beitragssumme und ist unter Persönliches Ziel anpassbar.
- Die separate Modellrechnung schreibt keine Verträge, Investments oder Fondspreise. Sie verwendet die tatsächlichen Zahlungstermine (monatlich, vierteljährlich, halbjährlich, jährlich, einmalig) ab Beginn, ohne weitere Zahlung am Ablauftag. Einmalzahlungen werden genau einmal berücksichtigt. Ein Wechsel zwischen den beiden Ansichten behält die Recheneingaben während der geöffneten Kundenansicht bei.
- Anbieter und Produkte bleiben im Modell optional. Produkte/Tarife verwenden die gleichen sieben optgroup-Kategorien wie die Vertragsverwaltung; eigene Bezeichnungen bleiben möglich.
- Das Versicherungsmodell verwendet die bisherigen festen Annahmen. Die 2,5 % Abschlusskosten werden auf laufende geplante Beiträge verteilt. Tarifspezifische Kosten einer Einmalzahlung sind darin nicht erfunden; tatsächliche tarifliche Kosten und Besteuerung müssen weiterhin geprüft werden. Die 12-Jahres-Prüfung der neuen Modellrechnung berücksichtigt das tatsächliche Kalenderdatum.
- Andere Anlagearten erhalten keine Versicherungsgebühren oder 12/62-Besteuerung. Beim Bausparen gilt ohne hinterlegten Tarifzins zunächst 0 %; Depotmodelle verwenden die feste 6-%-Annahme vor noch nicht hinterlegten individuellen Kosten/Steuern. Förderungen werden separat ausgewiesen und nicht als bereits vorhandenes Guthaben behandelt.
- **Keine zusätzliche SQL für V40.** Die V39-Speicherfunktion und die bereits vorhandene JSON-Spalte werden weiterverwendet. Die V39-Aktivierung selbst bleibt erforderlich und wurde nicht durch eine Site-Veröffentlichung ausgeführt.

V40 gezielt geprüft: 14 Tests zu Bestandsübernahme, Zahlungsrhythmen, Einmalzahlungen, ungültigen Eingaben, Monatsenden/Schaltjahr, 12-Jahres-Stichtag, Förderregeln und Policenkosten. Ein Rendercheck bestätigt die kurze Modellansicht und sieben Produktkategorien. Die bisherigen projektweiten TypeScript-Befunde außerhalb der Investmentdateien bleiben gesondert zu behandeln.

## Anlagearten

| Anlageart | Werte / Verarbeitung |
|---|---|
| Fondsgebundene Versicherung | Bestehendes Policenmodell, Fondsaufteilung, vereinbarte Beitragssumme, Beginn/Auszahlung/Alter; bestehende Monatsfortschreibung |
| Depot | Guthaben, eigene Einzahlungen, Sparrate, Renditeannahme und laufende Kosten optional; manuelle Depotstände |
| Bausparvertrag | Guthaben, Bausparsumme, Mindestansparung, Guthabenzins, Darlehenszins, Abschlussgebühr, laufende Kosten, Bewertungszahl; manuelle Bankstände |
| Altersvorsorgedepot | Planung ab Produktstart 2027, Förderjahr/-berechtigung, Jahreseigenbeitrag, zugeordnete Kinder, Bonusstatus, Produktvariante, Zertifizierung, tatsächliche Zulagen, Auszahlungsform/-alter, Teilkapitalauszahlung |
| Sonstige Anlage | Guthaben, Einzahlungen, Laufzeit/Ziel, optionale Rendite und Kosten; manuelle Stände |

Andere Anlagearten werden von der Versicherungs-Monatsfunktion ausgeschlossen. Sie erhalten weder Policenkosten noch eine 12/62-Steuerreserve. Zielzeiten benötigen bei ihnen ausdrücklich eingetragene Rendite/Zinsen und laufende Kosten. Sie sind vor individuellen Steuern und künftigen Förderzahlungen. Die Zielanzeige eines Bausparers verwendet nur Guthaben, nicht Darlehen oder die komplette Bausparsumme; sie ist keine Zuteilungszusage.

Beim Altersvorsorgedepot basiert die Jahresförderung auf dem bestätigten Reformstand vom 15.09.2026, nicht dem alten Entwurf. Ungeprüfte oder mittelbare Berechtigung erzeugt keine vermeintlich verbindliche Förderung. Zulagenprognosen werden nicht dem tatsächlichen Kontostand zugeschlagen. Erhaltene Zulagen sind von eigener Einzahlung und Wertzuwachs getrennt. Individuelle Steuererklärungen, staatliche Anträge und Anbieterabschlüsse werden nicht automatisiert. Anbieter-/Tarifwerte und Zertifizierung sind nach tatsächlichem Produkt zu ergänzen; künftige Rechtsänderungen erfordern Aktualisierung der versionierten Regeln.

Quellen: [BMF: Reform der privaten Altersvorsorge](https://www.bundesfinanzministerium.de/Content/DE/FAQ/reform-der-privaten-altersvorsorge.html), [Bundesregierung: Beschluss und Produktstart](https://www.bundesregierung.de/breg-de/aktuelles/reform-private-altersvorsorge-2400072).

## Prüfung und noch offener Ablauf

Gezielte Tests verwenden die tatsächlichen V15-Tabellen und RLS sowie V31-Verlaufsregeln in einer isolierten PostgreSQL-Engine: V15-Kompatibilität, ursprüngliche/neue Monatsfunktion, atomare Fehlerbehandlung, Wiederholung, Fremdkunden-/anonymer Zugriff, Admin/Backoffice, Bestandsbearbeitung und Anlagearten. Formulartests prüfen Datenübernahme, unbekannte Einzahlungen, Zahlenformate, Fördergrenzen und Ausschluss der Versicherungs-Steuerfunktion bei anderen Produkten. Ein erfolgreicher lokaler Test ist kein Nachweis einer bereits ausgeführten Live-Migration.

Nächster Schritt bleibt **4. Testinvestment anlegen** nach Aktivierung dieser SQL. Erst nach bestätigtem Speichern und Sichtbarkeit bei Kunde/Admin weiter:

5. Fondsmonatswerte: passende Anteilsklasse/ISIN, Stichtage, Quellen und EUR-Umrechnung, Anfangsstand vs. Monatsabschluss, Beitragszeitpunkte, Ausschüttungen/Wiederanlage; Monatsmodell gegen Versichererabrechnung prüfen. Depot-/Bankstände werden bei anderen Anlagearten manuell gepflegt.
6. Vollständige Sicherheitsprüfung einschließlich direkter API-/RLS-Zugriffe, Dokumente, Mitarbeiterrechte, Auditlog und Admin-2FA. Die hier geprüften Speichergrenzen ersetzen diese Gesamtprüfung nicht.
7. Versicherungs-Kosten-/Steueransicht einschließlich Voraussetzungen und Ausnahmen der 12/62-Regel; weitere Anlagearten haben bewusst keine pauschale Versicherungsbesteuerung. Bausparförderung und persönliche Depot-Steuerberechnung sind noch kein eigener Steuerrechner.
8. Ausstehende Einladung/Chat/Empfehlungen/Prämien/Mandat/Löschablauf einschließlich 24-Stunden-Automatik und E-Mail-Versand gezielt testen.
9. Mobilprüfung und finaler Backoffice-Leitfaden als PDF auf Basis bestätigter Ergebnisse.
