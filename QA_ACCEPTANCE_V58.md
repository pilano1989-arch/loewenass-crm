# V58 – Kundeninformation zur Aufbewahrung und formelle E-Mails

Stand: 14.10.2026. Ausgangsstand: fcc25ca2c938c7285fa5520866d189dd182888a1 (V57).

## Änderungen

- Das Feld „Aufbewahrung / nächster Löschschritt“ erklärt jetzt ausdrücklich die Übermittlung an den Kunden. Eine ausklappbare Formulierungshilfe nennt Datenkategorien, Zweck, geprüfte Rechtsgrundlage, Aufbewahrungsende oder Endkriterium und nächsten Schritt. Der Prüftermin wird als Wiedervorlage bezeichnet, nicht als automatische Löschung oder Verlängerung gesetzlicher Fristen.
- Die vorhandene gemeinsame Freigabe umfasst die Kundeninformation. Neue Freigaben verlangen serverseitig `confirmCustomerNotice=true`; eckige Platzhalter müssen ersetzt werden. Die Prüfung validiert keine materielle Rechtsgrundlage – diese muss das Backoffice fallbezogen prüfen.
- Erst bei der ersten ausdrücklich bestätigten Freigabe wird `selection.retentionNoticeVersion=58` innerhalb des bestehenden Freigabe-Locks gespeichert. Der gespeicherte Text und der Prüftermin stehen dann in Unterlagen- und Fristmail. Die bestehende unveränderliche Paketprüfdokumentation enthält den bestätigten Aufbewahrungsvermerk. Keine zusätzliche Datenbankmigration.
- Historische interne Vermerke bleiben intern. Bei bereits begonnenem Versand wird die Kennzeichnung nicht nachgetragen. Die Mitarbeiteransicht kennzeichnet alte interne Vermerke ausdrücklich.
- Neue App-eigene E-Mails verwenden Sie/Ihr: Unterlagen, Downloadcode, Fristinformation, beide Berater-Statusmails sowie die über user-management erzeugten Einladungen und neuen Zugangslinks.
- Kundenmails unterscheiden Zugangssperre, Mandatsumfang, fortbestehende Versicherungs-/Anlageverträge und Datenlöschprüfung. Downloadablauf und mindestens 24 Stunden Vorlauf bleiben eigenständige Fristen. Kontakt, Datenschutzrechte, Beschwerde und gerichtlicher Rechtsschutz sind genannt.
- SMTP-Idempotenz bleibt unverändert. Vor Nachrichtenauswahl wird nur der vorhandene Payload-Hash gelesen. Ein neuer Auftrag nutzt die Sie-Fassung; ein bereits beanspruchter Auftrag muss exakt mit der aktuellen oder unverändert eingefrorenen V57-Fassung übereinstimmen. Unbekannte Payloads bleiben gesperrt. Akzeptierte, unsichere und bereits abgelehnte Aufträge werden weder zurückgesetzt noch unter neuen Schlüsseln erneut verschickt. Bei künftigen Textänderungen die dann beanspruchte V58-Fassung ebenfalls erhalten.
- Der bestehende Leitfaden wird unter derselben Dateiidentität auf eine vierseitige V58-Fassung aktualisiert; alte V17/Brevo-Anweisungen und die überholten fünf separaten Pflichtvermerke entfallen. Drei fallbezogene Muster stehen auf Seite 3.

## Verifikation

- 55 relevante automatisierte Tests erfolgreich, ohne übersprungene Tests: Export, Behörden-/Mitarbeitergrenzen, Freigabe, Schutz historischer Notizen, Vorlage-Platzhalter, wiederholte Freigabe, SMTP-Idempotenz und Fehlerzustände, formelle Einladungen, Datenbank-Tests für 24-Stunden-Aufträge und Rechte.
- 7 öffentliche Routen aus dem Produktionsbuild als HTML erfolgreich gerendert.
- Produktionsbuild erfolgreich; `git diff --check` erfolgreich. Keine vollständige App-Abnahme oder interaktive Browserprüfung behauptet.
- Produktive Edge-Versionen: customer-offboarding v8 ACTIVE, SHA 180f4bc25a35584d99181f37105001475e46dbf3519d3eda8b461315097f2e5c; user-management v3 ACTIVE, SHA 0dae6cfc747d2240a10303ec30571e8e13ec0bce37e83c1f5a9c1f43774a5f17. Bestehende eigene Authentifizierung und verify_jwt=false beibehalten.
- Produktive Requests ohne Region werden weiterhin mit 503 abgewiesen; ohne Anmeldung bei expliziter Frankfurt-Region beide Endpunkte mit 401. Keine E-Mail für diesen Test versandt.
- Hintergrunddienst-Heartbeat nach Deployment: 14.10.2026 11:07:02.109 UTC. Bestehende Kundenaufträge und Fristen wurden nicht geändert. Der tatsächliche 24-Stunden-Praxistest ist damit nicht ersetzt.
- Leitfaden auf vier Seiten gerendert und jede Seite visuell geprüft.

## Rechtliche Quellenprüfung und verbleibende Grenzen

Tatsächliche Quellen am 14.10.2026 gelesen, nicht allein Suchauszüge:

- https://www.baden-wuerttemberg.datenschutz.de/dein-recht-auf-loeschung/ – Löschgründe und Ausnahmen, grundsätzlich monatliche Antwortfrist, begründete Verlängerung, Information über Nichtlöschung und Rechtsbehelfe.
- https://www.gesetze-im-internet.de/hgb/__257.html und https://www.gesetze-im-internet.de/ao_1977/__147.html – unterschiedliche Aufbewahrungskategorien und Fristberechnung. Kein pauschaler Zehnjahresvermerk für die gesamte Kundenakte.
- https://www.gesetze-im-internet.de/gmbhg/__35a.html – Angaben auf GmbH-Geschäftsbriefen.
- https://www.datenschutzkonferenz-online.de/media/kp/dsk_kpnr_10.pdf und https://www.datenschutzkonferenz-online.de/media/kp/dsk_kpnr_11.pdf – ergänzende Orientierung zu Transparenz/Speicherdauer und Löschung. Stand 2018, laut aktuellem DSK-Verzeichnis in Überarbeitung; keine eigenständige aktuelle Rechtsnorm.
- https://loewenass.de/impressum/ – Gesellschaftsname, Geschäftsanschrift und Kontakt. Dort sind aktuelle Registergericht-/HRB-Angaben und die vollständige Liste der Geschäftsführer nicht hinreichend ausgewiesen. Die Vermittlerregisternummer ist keine Handelsregisternummer.

Offen, daher keine abschließende rechtliche Gesamtfreigabe:

1. Aktuelle Registerunterlagen für vollständigen Mail-Fuß bestätigen. Die nicht verifizierten Registerangaben wurden nicht erfunden; ein Impressumslink allein ersetzt erforderliche Pflichtangaben nicht.
2. Supabase Auth verwaltet eigene Templates für Selbstregistrierung, Passwortzurücksetzung und Adressänderung. Diese Konfiguration war über die verfügbaren Connector-Funktionen nicht abruf-/änderbar. Keine Umstellung dieser separaten Vorlagen behauptet. Nächster Schritt: Authentication → Email Templates, aktuelle Inhalte und Redirect-Variablen prüfen, Sie-Fassung hinterlegen, je Vorgang Testposteingang bestätigen.
3. Verbindliche Aufbewahrungsmatrix und belegte vollständige spätere Löschung einschließlich weiterer Ablagen/Sicherungskopien fehlen weiterhin. Die bestehende Zugangssperre löscht nicht vollständig Auth-Konto, Profil und Kundenakte. Das Backoffice muss die weitere Bearbeitung verantwortlich verfolgen. Formulierungen allein machen das Verfahren nicht vollständig DSGVO-konform.
4. Für die endgültige rechtliche Freigabe müssen die konkrete Geschäftstätigkeit, besondere Datenkategorien und die tatsächlichen Aufbewahrungs-/Löschprozesse mit qualifizierter Datenschutz-/Rechtsberatung abgeglichen werden.
