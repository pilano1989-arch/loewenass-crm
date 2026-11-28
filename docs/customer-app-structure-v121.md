# Kunden-App: Budget und schlanke Navigation

Stand: 14.11.2026. Maßstab ist die von Alex bereitgestellte Bildschirmaufnahme der investmentorientierten Meierle-App. Für Löwen Assurance bleibt die ganzheitliche Beratung erhalten; Kunden sehen wenige verständliche Einstiege. Der Referenzvergleich betrifft die gezeigte Anwendung, nicht Vermutungen über interne Abläufe anderer Unternehmen.

Als Admin kann die neue Oberfläche unter **Verwaltung → Vorlagen & Prozesse → Vorschau Kunden-App** mit klar gekennzeichneten Beispieldaten geöffnet werden. Die Vorschau führt keine Kundenaktionen, Zahlungen oder Freischaltungen aus. Der Freiheitsrechner ist darin lokal ausprobierbar.

## Bedienung

Vier Hauptpunkte unten: **Start, Budget, Vermögen, Service**. Budget, Vermögen und Service öffnen ihre kurze Themenauswahl von unten. Das Profil oben rechts enthält Stammdaten, Konto/Datenschutz, Installation und Abmeldung. Die Kunden-App besitzt keine zusätzliche Seitenleiste. Die interne CRM-Navigation bleibt getrennt.

Die Startseite zeigt eine kurze Begrüßung, den monatlichen Spielraum laut eigener Budgetplanung, Zielbilder in einer horizontalen Reihe und den tatsächlich zugeordneten Beraterkontakt. Es gibt keine pauschale Behauptung über vollständige Verträge, Kontoschutz oder ein angeblich offenes Pflichtmandat. Persönliche Ziele mit Investmentbestand zeigen reale gespeicherte Werte. Plus-Sparziele zeigen den manuell erfassten Stand samt Datum.

## Grundbudget

Unter Budget → Monatsbudget werden eigene Posten in den Kategorien Einnahmen, Wohnen, Versicherungen/Vorsorge, Mobilität, Lebenshaltung, Verträge/Abos, Freizeit/Sonstiges, Rücklagen und Investieren angelegt. Kategorien bleiben zugeklappt, bis sie benötigt werden. Ein Posten enthält Bezeichnung, Betrag, Zahlungsweise und optional die erste Fälligkeit. Monatliche, vierteljährliche, halbjährliche und jährliche Beträge werden für die Planung auf einen Monat umgerechnet. Verplant umfasst Ausgaben, Rücklagen und Investitionen. Der Spielraum ist die Differenz zu den Einnahmen.

Beträge aus bereits erfassten Verträgen können im Postenformular ausdrücklich übernommen und geprüft werden. Eine Vertragszuordnung wird nicht zweimal importiert. Spätere Vertragsänderungen überschreiben die bestätigte Budgetplanung nicht automatisch.

## Budget Plus

Das Paket wird pro Kunde ausdrücklich vom Admin unter **Kunden → Kundenakte → Übersicht → Stammdaten → Kunden-App · Budget** freigeschaltet. Backoffice und Kunde können sich das Paket nicht selbst freigeben. Es handelt sich um eine Funktionsfreigabe ohne Zahlungsabwicklung und ohne festgelegten Preis.

- **Monat:** Tatsächlich erfolgte Einnahmen, Ausgaben, Rücklagen und Investments erfassen, korrigieren oder löschen. Plan/Ist-Vergleich auf Monatsbasis und direkter PDF-Download des gewählten Monats. Jahreszahlungen erscheinen im tatsächlichen Zahlungsmonat, der Plan bleibt ein monatlicher Durchschnitt. „PDF herunterladen“ lädt die aktuellen Angaben erneut mit derselben Kundenberechtigung und erstellt eine druckfertige persönliche Übersicht im aktuellen Löwen-Assurance-Layout: ausgewählter Monat, Erstellzeitpunkt, aktueller Plan/Ist-Vergleich und sämtliche erfassten Zahlungen. Mehrseitige Listen haben wiederholte Tabellenköpfe und Seitenzahlen. Es öffnet sich kein zusätzliches Vorschaufenster. Die PDF wird auf dem eigenen Gerät erzeugt und nicht öffentlich abgelegt; sie ist kein Kontoauszug. Bei gesperrtem Plus, fehlgeschlagenem Laden oder ungültigen Daten wird kein veralteter Export heruntergeladen.
- **Abos & Fälligkeiten:** Dieselben Budgetposten verwenden. Aus erstem Zahlungsdatum und Zahlungsweise ergeben sich die Fälligkeiten. Bezahlt beziehungsweise Eingegangen öffnet ein Formular zur Bestätigung von Betrag und tatsächlichem Zahlungsdatum. Ein künftiger Termin wird nicht automatisch als bezahlt behandelt. Abos ohne Fälligkeit bleiben als solche sichtbar.
- **Sparziele:** Eigenes Ziel mit Bild, Zielbetrag, tatsächlich angespartem Betrag und Standdatum. Fortschritt wird daraus berechnet. Diese manuelle Angabe ist keine Bankanbindung und verändert kein Investmentkonto. Sparziele erscheinen auch auf der Startseite, solange das Paket freigeschaltet ist.

Bei Deaktivierung bleibt das Grundbudget nutzbar. Plus-Daten bleiben gespeichert; Lesen, Export und Änderungen sind bis zur erneuten Freigabe serverseitig gesperrt.

## Finanzielle Freiheit

Der einzige neu hinzugefügte Rechner heißt **Finanzielle Freiheit** und ist unabhängig von Plus nutzbar. Eingaben: gewünschter Monatsbetrag in heutiger Kaufkraft, heutiges Alter, Wunschalter, vorhandenes Kapital und monatliche Sparrate. Unter Rechenannahmen lassen sich Rendite vor Kosten und Steuern, laufende Kosten, vereinfachter Modell-Steuersatz auf positive Jahreserträge, Inflation sowie Kapitalerhalt oder Verbrauch bis zu einem Endalter bestimmen. Ergebnis: erforderliches Zielkapital, erforderliche Sparrate, Kapital mit der gewählten Sparrate und rechnerische Lücke.

Die Rechnung arbeitet in heutiger Kaufkraft mit inflationsangepassten Einzahlungen am Monatsende. Entnahmen beginnen im Folgemonat nach Erreichen des Wunschalters. Kapitalerhalt erfordert eine positive angenommene reale Rendite. Annahmen lassen sich ausdrücklich speichern. Seit Modellversion 2 gelten die zentralen Grundannahmen 6 % Bruttorendite, 0,77 % laufende Kosten und 2 % Inflation. Der anpassbare Steuer-Modellsatz startet mit 26,375 %; im vereinfachten Freiheitsmodell wird er jährlich auf positive Erträge nach Kosten angewendet. Individuelle Besteuerung, Teilfreistellung, Freibeträge und Steuerstundung sind nicht abgebildet. Versicherungsrechnungen berücksichtigen ihre produktspezifischen Kosten und Auszahlungsregeln getrennt. Alte gespeicherte Nettoannahmen bleiben unverändert als Altstand kenntlich und werden nur nach ausdrücklicher Übernahme und Speicherung ersetzt. Es gibt keine Renditegarantie und keine automatische Produktempfehlung.

## Gemeinsame Daten und Berechtigungen

Das Budget lässt sich im CRM über den bereits vorhandenen Bereich Weitere Kundenangaben → Budget öffnen. Kunden, Admin und Backoffice bearbeiten dieselben Daten. Zugeordnete aktive Berater können das freigegebene Budget lesen. Ein Zugriff auf fremde Kunden wird serverseitig verweigert. Interne Zugriffe benötigen eine entsperrte CRM-Sitzung. Geschäftsänderungen an Budgetposten, Zahlungen, Zielen, Rechenannahmen und Freischaltung werden mit handelnder Person und geänderten Feldnamen protokolliert; vertrauliche Inhalte werden nicht in den Ereignistext kopiert. Technische Veröffentlichungen sind keine Geschäftseinträge.

## Referenzmaterial

Die öffentlich zugänglichen Produktseiten von budget-profi.store zeigen Haushaltsplanung, Transaktionsübersichten, Kategorien, Budget/Ist, Abos, Sparziele und weitere Tabellenpakete. Die gekauften vollständigen Google-Sheets-Dateien wurden nicht abgerufen. Das CRM verwendet eine eigenständige Umsetzung mit eigenen Feldern und Berechnungen und bindet keine fremde Tabellenkopie ein.

## Beraterkontakt und Speicherzustand (V123)

Interne Nutzer öffnen ihr eigenes Beraterprofil über ihren Namen unten in der CRM-Seitenleiste. JPG-, PNG- und WebP-Fotos bis 8 MB werden lokal quadratisch zugeschnitten und in ein kompaktes JPG ohne ursprüngliche Dateimetadaten umgewandelt. Erst Speichern bestätigt die Änderung. Das Foto bleibt geschützt und erscheint auf Start und unter Service → Termin & Kontakt ausschließlich beim tatsächlich zugeordneten aktiven Berater. Ohne Foto werden Initialen verwendet; die Kontaktdaten stammen weiterhin aus der Mitarbeiterverwaltung. Kundenzugänge können keine Beraterfotos verändern.

Die erweiterten Kundenangaben stehen innerhalb der Kundenakte, mit Zurück zur Kundenübersicht. Bei Stammdaten, Prozessen und Budget unterscheidet der gemeinsame Speicherhinweis offene Eingaben, laufende Speicherung, bestätigte Speicherung und unbestätigte Speicherung. Das ist kein pauschaler Nachweis, dass alle anderen Systembereiche gespeichert wurden. Verlassen während einer laufenden erfassten Speicherung wird verhindert; fehlgeschlagene Änderungen bleiben als nicht bestätigt erkennbar. Weitere Formularbereiche werden im Gesamtplan gesondert erfasst.
