# V38 – tatsächlichen Fondsbestand korrigieren

Der Screenshot vom 15.09.2026 zeigt noch LU1642889601 / LU1960219571 / LU0368236583. Der V37-Button prüfte nur Metadaten der bereits vorhandenen Ziel-ISIN LU0122379950 und war deshalb nicht sichtbar. V38 ersetzt diesen Ablauf; **V37 ist keine Anleitung mehr für die Bestandskorrektur**.

## Einmalige Benutzeraktion

In Fondsverwaltung ist oben „Fondszuordnung korrigieren“ mit „Korrektur-SQL kopieren“, Download und „Erneut prüfen“ sichtbar, solange der tatsächlich geladene Bestand nicht passt. Die kanonische SQL liegt in `public/updates/LoewenAss_V38_Fondsbestand_Korrektur.sql` und wird unverändert als Download ausgeliefert.

Die ganze SQL im bestehenden Supabase-Projekt als neue Query mit Ausführungsrolle **postgres** ausführen. Keine alten Queries, Tabellen oder Konten löschen. Vier Ergebniszeilen `loewenass_v38_fondsbestand_erfolgreich` erwarten, danach in der App „Erneut prüfen“. Die Korrektur ist erst nach erfolgreicher SQL-Ausführung und erneutem Datenabruf als erledigt zu melden. Veröffentlichung allein ändert keine Supabase-Daten.

## Umfang

- Zielklassen: Global Technology LU0099574567 A (EUR), Healthscience LU0122379950 A2 USD, World Mining LU0172157280 A2 EUR, Artificial Intelligence IE00BGV5VN51 1C (USD als Fonds-/Anteilsklassenwährung, unabhängig von der Handelswährung).
- Primärquellen pro ISIN sind in `app/fund-catalog.ts` verlinkt. Die vom Nutzer vereinbarten ISINs bleiben die Zielvorgabe; dies ist keine Fondswechselorder beim Versicherer.
- Fehlende Zielklassen werden ergänzt, vorhandene Ziel-IDs erhalten, falsche Metadaten berichtigt. Alte Klassen bleiben als inaktive Datensätze erhalten.
- Nur eindeutige, noch nicht bewertete Pilot-Aufteilungen werden auf die bestätigte Zielklasse umgehängt. Prozentsätze, Kunden-/Vertragsverknüpfungen, Startwerte, Kontostände und Snapshots bleiben unverändert.
- Kein Löschen von Fonds/Kursen; kein Kopieren von Kursen zwischen ISINs; kein Reskalieren von Gewichten. Alte NAVs werden niemals als neue Anteilsklasse umetikettiert.
- Bei doppelter alter/neuer Zuordnung, bewerteter Altzuordnung, fehlender Grundlage oder weiteren unbekannten aktiven Fonds: vollständiger Transaktionsabbruch mit verständlicher Meldung. Es wird keine Permission-Sperre umgangen.
- Es gibt keine Änderungen an Rollen, RLS, profiles, Auth, Storage oder bestehenden Funktionen. Vorhandene Audit-Trigger bleiben wirksam; ein SQL-Aufruf ist kein vorgetäuschter Benutzer-Login.
- Der Katalogstatus prüft tatsächliche aktive Datensätze und verbliebene Allokationsreferenzen, statt eine visuelle Währungsberichtigung als gespeicherten Erfolg auszugeben.
- Bis zur Korrektur sind Investmentänderungen und Monatswert-Speicherung in der Oberfläche gesperrt. Die unveränderte freie Modellrechnung bleibt benutzbar. Dies ersetzt nicht die noch geplante vollständige serverseitige Sicherheitsprüfung.

## Prüfung und weitere Reihenfolge

Tests decken den konkreten Screenshotzustand, sichtbare Korrekturschaltflächen, Bestands-/Referenzprüfung sowie SQL-Ausführung gegen die V15-Tabellendefinitionen in einer isolierten PostgreSQL-Engine ab. Keine Ausführung gegen die produktive Datenbank und keine angemeldete Live-Kundensitzung.

Nach Übernahme: Schritt 4 Investment-Testvertrag. Schritt 5 Basis-/Monatswerte aus passenden Anbieterquellen, Stichtage, EUR-Umrechnung und Quellenbelege; ausschüttende Klassen und Wiederanlage nicht mit reinen NAV-Veränderungen gleichsetzen. Schritt 6 vollständige Sicherheitsprüfung; Schritt 7 Kosten-/Steueransicht. Modellkosten, Renditeannahmen und Steuerregeln wurden mit V38 nicht verändert.
