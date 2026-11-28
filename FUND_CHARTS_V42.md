# Fondsentwicklung V42

Vier untereinander angeordnete, unabhängig wählbare Diagramme unter Investments → Fondsentwicklung; auch in der Verwaltung erreichbar. Zeitraumwahl: laufender Kalendermonat, laufendes Kalenderjahr, letztes vollständiges Kalenderjahr, rollierende fünf und zehn Jahre. Beim 2019 aufgelegten Xtrackers wird die längste Auswahl als „Seit Auflegung“ bezeichnet.

## Daten und Berechnungsbasis

| ISIN | Reihe | Quelle |
|---|---|---|
| LU0099574567 | EUR-Schlusskurse Börse Stuttgart; keine Wiederanlage von Ausschüttungen | finanzen.net, öffentliche historische Kurstabelle |
| LU0122379950 | USD-Anteilspreise der thesaurierenden A2-Klasse | BlackRock, Produkt 229338, Export „Historical NAVs“ |
| LU0172157280 | EUR-Anteilspreise der thesaurierenden A2-Klasse | BlackRock, Produkt 229342, Export „Historical NAVs“ |
| IE00BGV5VN51 | Adjustierte USD-Fondsreihe ab Auflegung am 29.01.2019 | DWS, öffentliche Performancechart-Daten |

Der Fidelity-Direktabruf und Onvistas historische API waren beim Aufbau nicht zugänglich. Deshalb verwendet ausschließlich dieser Chart die explizit gekennzeichnete Stuttgarter Börsenpreisreihe derselben ISIN. Dies ist **kein NAV-/BVI-Total-Return-Verlauf**. Es werden keine fremden Anteilsklassen, Benchmarkreihen oder geschätzten Zwischenwerte eingesetzt. Den Datenstand und die genaue Kursbasis zeigt die Oberfläche an. Intraday-Kurse des laufenden Tages werden bei Fidelity ausgeschlossen.

Die Ausgangsreihen wurden am 16.09.2026 abgerufen; alle vier enthalten Daten bis 15.09.2026. Die drei älteren Fonds reichen bis 02.01.2015 zurück, Xtrackers bis 29.01.2019. Feiertage bleiben ohne erfundene Beobachtung. DWS-Zeilen mit leerem Fondswert werden ausgelassen, selbst wenn ein Benchmarkwert existiert.

`/api/fund-history` erlaubt GET für die vier festen ISINs. Externe URLs, Anteilsklassen und Börsenplätze sind fest hinterlegt. Die Quellen werden beim Aufruf automatisch aktualisiert und höchstens sechs Stunden zwischengespeichert. Eine täglich neu geöffnete Ansicht bzw. der Tageswechsel lädt entsprechend neue Daten. Es gibt keinen zusätzlichen ChatGPT-Zeitplan. Die Monatsautomatik V41 bleibt separat.

`data/fund-history.json` enthält auf 100 normierte, echte historische Reihen als geprüften Rückfall. Ein Ausfall der externen Quelle zeigt diese Daten mit sichtbarem Hinweis und kurzem Cache von fünf Minuten. Ein alter Stand wird nicht als aktueller Monat mit 0 % ausgegeben. Datenlücken über 14 Tage werden angezeigt. Monat/Jahr beginnen mit dem letzten verfügbaren Schlusswert vor Periodenbeginn; für rollierende Zeiträume gilt der Schlusswert am bzw. vor dem Vergleichstag. Fehlende Randwerte werden nicht still als vollständige Periode ausgegeben.

## Wartung und Abgrenzung

Optional den gespeicherten Rückfall aktualisieren:

```sh
bash scripts/sites-env.sh -- node scripts/refresh-fund-history.mjs
```

Der Befehl ersetzt die Datei erst, wenn alle vier Abrufe erfolgreich und aktuell sind. Anschließend Tests und Build durchführen und normal veröffentlichen. Die Laufzeit-Aktualisierung benötigt diesen Befehl nicht.

**Keine Chartdaten in den Monatsabschluss V41 übernehmen.** Insbesondere Fidelity-Börsenkurse sind keine Bewertungsgrundlage für die Vertragsfortschreibung. Kundenguthaben, Beiträge, Monatswerte, Zahlungspläne, Rollen und Supabase-Schema werden von V42 nicht verändert.

## Prüfung und Rücknahme

`tests/fund-history-v42.test.mjs` prüft Periodengrenzen, Kalenderjahre, Schalttag, Berlin-Zeitzone, fehlende Daten, Auflegung, exakte BlackRock-Klassen, adjustierte DWS-Reihen, Fidelity-Schlusskurse, API-Beschränkung, Cache, Ausfallanzeige, alle vier Originalverläufe und Kundenansicht. Zusätzlich die bestehenden V41-UI-Tests ausführen.

Vorheriger Stand: V41, Commit `54ee5c9eb47298cee3eb3176867ce6abbec9601c`, Sites-Version `appgprj_6a9218d5b4a48191a399a1eeb9c7fd11~appgver_75ee9ccfa8f48191b3d5b30898a5d308`. Rücknahme durch erneutes Veröffentlichen dieser Version; keine Datenbank-Rückmigration nötig.
