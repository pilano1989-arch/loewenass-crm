# Löwen Assurance · Altersvorsorgerechner und App-Ansicht

Stand 20.11.2026. Die bestehende AVD-Anfrage bleibt eigenständig. Der neue Rechner ist unter Vermögen → Altersvorsorgerechner erreichbar; die Startkachel Altersvorsorge berechnen öffnet ihn.

## Kurzer Kundenweg

Geburtsjahr, Rentenalter, Vorsorgeart (private Rentenversicherung oder Fonds-/ETF-Depot) und vorhandenes Vorsorgekapital angeben. Das eigene Geburtsjahr wird nach Möglichkeit aus dem Kundenprofil vorbelegt. Startkapital ist optional und kann übersprungen werden. Der Sparbetrag wird im Ergebnis über den Regler oder die Zahleneingabe geändert. Grafik und Ergebnis reagieren sofort; das Löwen-Favicon steht oben rechts.

Die Ergebnisansicht zeigt das mögliche Vermögen nach Kosten sowie eine rechnerische monatliche Kapitalentnahme bis Alter 85. Bei privater Rentenversicherung wird die bestehende vereinfachte Steuerreserve verwendet; beim Depot bleibt die Auszahlung vor individuellen Steuern gekennzeichnet. Das ist keine berechnete lebenslange Versicherungsrente. **Vorsorge besprechen** öffnet den vorhandenen Bereich Termin & Kontakt; es wird dabei keine zusätzliche E-Mail versendet und kein Depot eröffnet.

## Gemeinsame Berechnungsbasis

Die Funktionen contributionPlan und projectPaymentPlan aus dem bestehenden Investmentrechner werden direkt verwendet. Der Verlauf stammt aus demselben monatlichen Durchlauf; bestehende Endwerte und Zahlungslogik werden nicht neu implementiert. Beginn ist der aktuelle Tag in deutscher Ortszeit, das vereinfachte Zielalter wird aus dem Geburtsjahr abgeleitet. Zeiträume werden als tatsächliche Kalendermonate mit anteiligem Restmonat berechnet.

Zentrale Vorgaben: 6 Prozent Bruttorendite und 0,77 Prozent Fondskosten. Für die private Rentenversicherung gelten die vorhandenen Modellvorgaben: 2,5 Prozent Abschlusskosten auf die geplanten laufenden Beiträge, verteilt auf höchstens 60 Monate; 9,5 Prozent Verwaltung auf Beiträge und aktuell 1,25 Euro monatlich je 10.000 Euro Vermögen. Für vorhandenes Startkapital werden keine unbekannten zusätzlichen Abschlusskosten erfunden. Beim Fonds-/ETF-Depot werden keine Versicherungskosten oder die 12/62-Regel angesetzt.

Die bestehende Versicherungsberechnung verwendet 15 Prozent Freistellung des positiven Ertrags; bei mindestens zwölf Jahren und Auszahlung ab 62 wird die Hälfte des verbleibenden Ertrags mit 30 Prozent Modellsteuersatz belastet, sonst die vorhandene pauschale Reserve mit 25 Prozent zuzüglich Solidaritätszuschlag. Individuelle Steuerprüfung bleibt Beratungsaufgabe. Beim Depot liefert die gemeinsame Engine keine individuelle Steuerzahl. Die monatliche Entnahme ist das verfügbare Kapital geteilt durch die Monate bis 85, ohne weitere Rendite in der Auszahlphase. Kosten, Steuern und Prognose sind Beratungsannahmen und kein Tarifangebot.

Für die Grafik bleibt eine gemeinsame Referenzskala beim Ziehen erhalten. Höhere direkt eingegebene Monatsbeträge erweitern die Skala; eine anschließende Verringerung normiert sie nicht wieder automatisch hoch. Eingaben werden in der Ansicht gehalten; es entsteht keine gespeicherte Kundenempfehlung oder neue Vertragsakte.

## App-Einstieg und Navigation

Echte Kundenkonten erhalten die Kunden-App mit vier festen unteren Bereichen Start, Budget, Vermögen und Service. Die weiteren Themen werden als Auswahl von unten geöffnet. Die Leiste berücksichtigt den sicheren unteren Bildschirmrand und besitzt einen eigenen Platzhalter im Inhaltsbereich, damit Inhalte erreichbar bleiben.

Interne Konten am ausdrücklichen Kunden-Login /app/login werden nach /app/vorschau geleitet, mit klarer Kennzeichnung Kundenansicht · Beispieldaten. Das betrifft auch das Adminprofil info@loewenass.de. Es werden keine Rollen geändert und keine privaten Kundenakte als Demo verwendet. Der CRM-Einstieg /crm/partner und explizite workspace=crm-Links behalten ihren bisherigen geschützten Weg. Die öffentliche Vorschau zeigt keine echten Kunden- oder Unternehmensdaten.

Die Vorschau nutzt dieselbe App-Hülle ohne seitlichen CRM-Rahmen. Mobile Auth-Eingaben sind mindestens 16 px groß, um den üblichen Fokus-Zoom von Safari zu vermeiden. Der allgemeine Nutzerzoom wird nicht global abgeschaltet. Eine physische Safari-/iPhone-Abnahme bleibt offen.

## Veröffentlichung und Abnahme

Live als Website-Version 149, Quellstand b9caa12d15395c0d30445891103efca6037ea889. Native Veröffentlichung appgdep_6b0063f16c1481919d7159d8d5e80736 erfolgreich, bestehende Runtime-Revision 2 erhalten. 32 gezielte Prüfungen für neue und bestehende Rechner, App-Einstieg, Navigation und Rollenrouting sowie TypeScript und Produktionsbuild bestanden.

Die veröffentlichte Kunden-Vorschau wurde im Browser unter https://loewenass.pillig-koeln.de/app/vorschau?page=retirement geprüft: vier Fragen, Favicon, Ergebnis, Zahlenfeld und Regler. Bei synthetischem Geburtsjahr 1989, Rentenalter 67 und 10.000 Euro Startkapital änderte der Sparbetrag 150 / 300 / 1.000 Euro das mögliche Vermögen auf 155.432 / 265.115 / 776.970 Euro und die rechnerische monatliche Entnahme bis 85 auf 666 / 1.141 / 3.357 Euro. Keine echte Kundenakte angelegt, kein Versand ausgelöst.

Die vier Buttons bleiben am unteren Viewportrand; Vermögen öffnet die Auswahl von unten. Kein horizontaler Seitenüberlauf im geprüften Desktop-Chrome-Viewport. Die tatsächliche Anmeldung mit info@loewenass.de und die Ansicht auf einem physischen Safari-/iPhone-Gerät wurden nicht ausgeführt. Das interne Routing zur deutlich markierten Beispielvorschau ist technisch getestet. Handbuchquellen und Online-Einweisung sind aktualisiert; keine neuen Rollen-PDFs erzeugt.
