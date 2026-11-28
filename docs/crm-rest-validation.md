# CRM-Ruhemodus: Verhalten und Prüfung

Stand: 04.11.2026

Ein Fenster- oder Tabwechsel sperrt einen entsperrten Arbeitsplatz nicht.
Beim Zurückkehren wird die Sitzung geprüft, ohne vorher die Sperrebene zu
aktivieren. Der manuelle Ruhemodus, eine von einem weiteren CRM-Tab ausgelöste
Sperre, die 60-Minuten-Inaktivität und das zwölfstündige Sitzungsende bleiben
unabhängig davon wirksam.

Die Browserprüfung verwendet die tatsächliche `CrmRestBoundary` mit einem
synthetischen RPC-Client und ohne echte Kunden- oder Zugangsdaten. Geprüft:

- Offene Eingabe bleibt bei Tabwechsel sichtbar und unverändert; keine PIN-Abfrage.
- Manuelles Sperren verdeckt die Eingabe und fordert die persönliche PIN an.
- Nach PIN-Entsperren bleibt die offene Eingabe erhalten.
- Nach 61 simulierten Minuten ohne Aktivität erscheint der Ruhemodus.

Ergänzend bestanden die acht bestehenden Prüfungen aus `crm-rest-v80`,
`crm-idle-v82` und `consulting-preview-download-v85` sowie der Produktions-Build.
Die Testoberfläche wird ausschließlich lokal bereitgestellt und vor dem
Paketieren aus Quell- und Build-Verzeichnis entfernt. Sie gehört nicht zum
veröffentlichten CRM.
# Sitzungsfortsetzung · 04.11.2026

Die vorgeschaltete PIN-Maske fragt vor einer Wiederaufnahme den serverseitigen
Sitzungsstatus ab. Eine bereits PIN-geprüfte, entsperrte und gültige Sitzung
fordert beim Wiederherstellen, Neuladen oder Öffnen eines weiteren Tabs keine
neue PIN an. Lokale Flags erteilen keine Freigabe.

Ein verifiziertes Entsperren informiert die weiteren CRM-Tabs. Jeder Empfänger
prüft erneut die eigene Sitzung, PIN-Version und Sperre auf dem Server. Eine
Nachricht allein entsperrt nichts; abweichende Auth-Sitzungen bleiben getrennt.
Bereits abgelaufene Inaktivität wird vor dem ersten Anzeigen der Kundenansicht
geprüft. Persönliche PIN, manuelle Sperre, 60 Minuten Inaktivität und die feste
zwölfstündige Sitzungsgrenze bleiben wirksam.

Lokale Browserprüfung mit synthetischer Sitzung: Wiederaufnahme ohne PIN,
zehn Minuten, Neuladen, zweiter Tab, manuelles Sperren beider Tabs, einmaliges
Entsperren beider Tabs, 59 Minuten ohne Sperre, 61 Minuten mit Sperre,
Erhalt offener Eingaben und Abmeldung nach zwölf Stunden erfolgreich geprüft.
Die Zeitgrenzen wurden simuliert; keine echten Konten oder Kundendaten geändert.
Die Fixture unter tests/browser wird nicht als produktive App-Route ausgeliefert.

