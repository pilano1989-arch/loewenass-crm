# LA-CRM · Eigene App-Adresse über GMX

Stand: 15.11.2026 · HISTORISCH: Zwischenadresse vom Nutzer durch
`loewenass.pillig-koeln.de` ersetzt. Die drei damaligen DNS-Einträge sind inzwischen
bei GMX gespeichert. Aktueller Stand: [Zugänge v129](LA-CRM-ZUGAENGE-V129.md).

## Verbindliche Entscheidung

Der Nutzer wählt die Subdomain unter seiner bestehenden GMX-Domain. Der
Bestandteil `pillig-koeln.de` bleibt in der tatsächlichen Browseradresse sichtbar;
der Nutzer hat dies ausdrücklich akzeptiert. Der vorherige Vorschlag
`app.loewenass.de` wird für diesen Schritt nicht weiterverfolgt. Eine Plattform-
oder Kontoadresse wird nicht als offizieller Markenlink verwendet.

Kein zusätzlicher Domainkauf, kein Domaintransfer und keine neue Website-Agentur
beauftragt. Die bestehende App und Datenhaltung werden weiterverwendet.
Vorhandene Domain-/Hostingtarife bleiben maßgeblich; ein kostenloses zusätzliches
GMX-Hostingpaket wird nicht vorausgesetzt oder bestellt. Nur vorhandene erweiterte
DNS-Einstellungen nutzen. Falls GMX eine kostenpflichtige Buchung verlangt,
nicht bestellen, sondern den konkreten Tarifblocker melden.

## Vorbereitete Domainanbindung

Die Subdomain wurde im bestehenden Site-Projekt angelegt:
`appgdom_6af99cb82fec8191882dd70d238ec8e5`, Status `pending`, TLS-Status `pending_validation` nach erneuter Prüfung.
Kein DNS-Eintrag wurde durch diese Arbeit geändert. Aus dieser Umgebung besteht
kein direkter Zugriff auf die GMX-DNS-Einstellungen.

Im DNS-Bereich der bestehenden Zone `pillig-koeln.de` sind genau diese Einträge
vorgesehen:

| Typ | Vollständiger Name | Wert |
| --- | --- | --- |
| CNAME | loewenass-app.pillig-koeln.de | custom-domains.chatgpt.site. |
| TXT | _openai-site-verification.loewenass-app.pillig-koeln.de | openai-site-verification=M7CpHWau-g90URC1Ebv2pKIrsL94aoClP4RaUBCnmF8 |
| TXT | _cf-custom-hostname.loewenass-app.pillig-koeln.de | c2b7d182-ce87-4073-aeff-fcfb97b523b2 |

Bei relativen Namen innerhalb der Zone lauten die Eintragsnamen
`loewenass-app`, `_openai-site-verification.loewenass-app` und
`_cf-custom-hostname.loewenass-app`. Im jeweiligen Eingabefeld prüfen, ob GMX die
Basisdomain selbst ergänzt, damit sie nicht doppelt angehängt wird.

Die technischen DNS-Zielnamen sind keine Weiterleitung der Browseradresse.
Vorhandene Root-A-, Mail-, NS- und sonstige Einträge nicht ersetzen. Keine
Umstellung der bisherigen Hauptdomain nötig. Der bestehende funktionierende
App-Zugang bleibt bis zur Abnahme erhalten.

## Bereits korrigiert

- Empfehlungslinks verwenden wieder die Adresse der tatsächlich geöffneten App;
  sie erzwingen nicht die abgelehnte Plattformadresse. Der Empfehlungscode wird
  als Pfadbestandteil kodiert.
- Aktive Online-Einarbeitung und Handbuchquellen verwenden den bestehenden
  Registrierungsweg über Kundenkonto anlegen und beschreiben die neue Adresse
  ausschließlich als noch nicht freigegebenes Ziel.
- Der v127-Vorschlag ist historisch als verworfen markiert. Der Maßnahmenplan
  enthält die neue Nutzerentscheidung und die notwendigen Folgeprüfungen.
- Auth-Rücksprünge, Kundenakten, App-Funktionen, Push-Schlüssel und Runtime-
  Einstellungen wurden nicht geändert. Bestehende PDF-Handbücher wurden nicht
  neu erstellt. Keine technischen Änderungen ins Betriebstagebuch schreiben.

## Nach DNS-Einträgen ausführen

1. Native Domain-/HTTPS-Prüfung abschließen. Die Zieladresse vorher nicht als
   funktionierenden Kundenlink weitergeben.
2. CORS-Allowlisten in Worker und betroffenen Serverfunktionen um den exakten
   neuen Origin ergänzen. Funktionen einzeln prüfen, keine pauschale Ersetzung
   des Abschluss-/Löschdienstes für eine URL-Änderung.
3. Supabase Auth: neue Bestätigungs-/Aktivierungs-/Wiederherstellungspfade gezielt
   erlauben; Site URL, tatsächliche E-Mail-Vorlagen und separat erzeugte Links
   zusammen prüfen. Alte erlaubte Rücksprünge bis zur Abnahme erhalten.
4. Registrierung, erneute Bestätigung, Anmeldung, Passwort-Wiederherstellung,
   E-Mail-Änderung und Mitarbeiter-/Kundeneinladung auf der neuen Adresse testen.
   Datenzugriff und PDF-/Dokumentabruf mit den unveränderten Rollen prüfen.
5. App-Installation und freiwilligen Handy-Push auf echten Geräten neu prüfen;
   diese Freigaben gehören zur jeweiligen Adresse. Dann erst den neuen Link als
   offiziellen Kunden-/VP-Einstieg ausgeben und Anleitung endgültig freigeben.

Der vollständige Wechsel ist noch nicht erfolgt. Es wurde kein neuer Dienst
bestellt und kein funktionierender Kundenlink behauptet.

## Technische Prüfung der Korrektur

TypeScript, Produktionsbuild, Python-Syntaxprüfung der Handbuchquelle und die
bestehenden Auth-Redirect-/HTML-Routentests sind erfolgreich. Ein Vergleich mit
dem vorherigen Quellstand bestätigt unveränderte Rollenbereiche und alle übrigen
Lerneinheiten. Die aktive Einstiegseinheit enthält keinen Plattformlink.

Der zusätzlich aufgerufene ältere Test `crm-learning-v99.test.mjs` scheitert an
seiner festen Erwartung Kursversion 2; der unveränderte vorherige Quellstand und
die aktuelle Fassung verwenden bereits Version 6. Dieser bekannte Bestandsfehler
wurde nicht durch eine unbeteiligte Änderung am Test kaschiert. Sein optionaler
Datenbanktest wurde nicht gestartet. Browser-/Endgeräteprüfung und Aktivierung
der neuen Subdomain stehen aus, solange die DNS-Einträge fehlen.
