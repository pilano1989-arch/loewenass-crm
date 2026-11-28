# Fonds-Korrektur V37

> Historischer Stand: Der Ablauf „Fondsangaben übernehmen“ wurde durch V38 ersetzt. Der tatsächliche Datenbestand enthält noch andere ISINs; für die aktuelle Korrektur ausschließlich `FONDS_KORREKTUR_V38.md` und `public/updates/LoewenAss_V38_Fondsbestand_Korrektur.sql` verwenden.

Stand: 15.09.2026. Anschluss an V36; kein Neuaufbau und kein Datenbank-Reset.

## Ergänzung: Überschrift im Kunden-Investmentrechner

„Modellrechnung“ bleibt als Oberzeile bestehen. Die Überschrift lautet nun „Investment bei Löwen Assurance berechnen“, wobei nur der Markenname zusätzlich semantisch fett/kursiv ausgezeichnet ist. Der Erklärungstext und die Berechnung bleiben unverändert.

## Auftrag und genaue Korrektur

Healthscience ISIN **LU0122379950** ist **BGF World Healthscience Fund A2 USD**, nicht A2 EUR.
Quelle: https://www.blackrock.com/no/individual/products/229338/blackrock-world-healthscience-a2-usd-fund

Die ISIN bleibt erhalten. Die EUR-Klasse LU0171307068 ist eine andere Anteilsklasse und wird nicht ungefragt ausgetauscht. Fonds-ID, Investments, Aufteilungen und gespeicherte Monatsstände werden nicht geändert.

## Einmalige Übernahme ohne SQL

Admin/Backoffice → Fondsverwaltung → **Fondsangaben übernehmen**.
Der Knopf erscheint nur, solange die beiden Datenbankfelder noch falsch sind.
Er aktualisiert ausschließlich `investment_funds.share_class` und `currency`, gefiltert nach bestehender ID UND ISIN. Die bestehende Supabase-RLS-Policy erlaubt das nur aktiven Admin-/Backoffice-Konten. Ein Fehler oder eine verweigerte Schreibberechtigung wird angezeigt, nicht umgangen. Erfolg wird erst nach Rückgabe der gespeicherten Zeile angezeigt.

Die korrekte Bezeichnung wird bereits vor der Übernahme in Fondsaufteilung und Auswahl angezeigt. Bis zur Übernahme ist die Monatswert-Speicherung im Adminformular gesperrt. Kein automatischer Schreibzugriff beim Laden der Seite.

## Währungen und Bestandsdaten

`investment_funds.currency` beschreibt die Anteilsklasse. Die vorhandene Fortschreibungslogik basiert dagegen weiterhin auf **EUR-Bewertungswerten** in `fund_values.unit_price`. Diese Begriffe werden in der Oberfläche getrennt.

- Bei neuen Werten muss die Währung der Quelle ausgewählt werden.
- EUR-Werte werden unverändert gespeichert.
- USD-Werte benötigen einen positiven Wechselkurs desselben Bewertungsdatums, ausgedrückt als **1 EUR = x USD**; gespeichert wird USD-NAV / Wechselkurs.
- Es gibt keinen angenommenen Standardwechselkurs und keinen automatischen Abruf.
- Umgerechnete Anteilspreise behalten bis zu sechs Nachkommastellen.
- Alte Werte werden NICHT automatisch umgerechnet. Die Datenbank enthält bisher keine Quellenwährung, weshalb eine pauschale Umrechnung falsche Ergebnisse erzeugen könnte.
- Vor Kundenfortschreibung ist deshalb eine ausdrückliche Prüfung der früheren EUR-Vergleichswerte erforderlich. Die Bestätigung wird bei Eingabeänderungen zurückgesetzt.
- Der bereits vorhandene Schutz abgeschlossener Monate bleibt bestehen.
- Die Konvertierung ist eine Eingabehilfe, keine neue serverseitige Preisprüfung. Die Original-USD-Zahl und der Wechselkurs werden noch nicht als eigene Felder gespeichert. Nachvollziehbare Quellen-/FX-Belege bleiben ein Teil von Schritt 5.

## Noch offen, nicht als erledigt melden

- Schritt 3: weitere Anteilsklassen, insbesondere Xtrackers-Basis-/Bewertungswährung und Fidelity-Ausschüttungen, abschließend gegen Versicherungsunterlagen prüfen.
- Schritt 4: verknüpften fondsgebundenen Testvertrag anlegen.
- Schritt 5: Quellen, einheitliche Stichtage, Ausgangswerte und EUR-Historie prüfen; Quellen-/FX-Belege berücksichtigen. Keine ungeprüften Altwerte auf Kunden anwenden.
- Schritte 6–7: Sicherheitsprüfung und Kosten-/Steueransicht. Bestehende Modellannahmen in dieser Korrektur unverändert.

Verifiziert: fokussierte Tests für Metadaten, ISIN-/ID-Erhalt, Währungswahl, Kursrichtung, ungültige Eingaben, Nachkommastellen und FX-bedingte Veränderung. Kein Zugriff auf eine angemeldete Kundensitzung; die Live-Datenbankübernahme und Prüfung vorhandener Werte erfolgt durch Admin/Backoffice.

Der Produktionsbuild funktioniert. Die projektweite TypeScript-Prüfung meldet weiterhin Fehler außerhalb der hier bearbeiteten Dateien, unter anderem in `auth-gate.tsx`, `consultation-notes.tsx`, `customer-data.tsx` und den Cloudflare-Worker-Typen. Sie wird nicht als bestanden ausgewiesen; diese Dateien wurden für die Fonds-/Überschriftenänderung nicht verändert.
