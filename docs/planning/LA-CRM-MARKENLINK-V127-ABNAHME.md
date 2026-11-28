# LA-CRM · Markenlink ohne zusätzlichen Domainkauf

Stand: 15.11.2026 · HISTORISCH: Vorschlag vom Nutzer verworfen.
Ersetzt durch [Eigene Markenadresse](LA-CRM-EIGENE-MARKENADRESSE-V128.md).
Die folgende Fassung dokumentiert ausschließlich den damaligen Stand; die
Plattformadresse ist kein freigegebener Markenlink.

## Entscheidung und Umfang

Die vorhandene Plattformadresse wird als teilbarer Markenlink verwendet:
https://loewenass-kundenportal.xandi8911.chatgpt.site/registrieren

Es wurde keine Domain gekauft, kein kostenpflichtiger Tarif bestellt und kein
DNS-Eintrag geändert. Die vorhandene Hosting-/Kontovereinbarung bleibt maßgeblich.
Die Website-Agentur ist für diesen Link nicht erforderlich. Die bisherige Domain
bleibt als kompatibler Zugang bestehen. Es werden keine Frames oder verdeckten
Weiterleitungen eingesetzt.

Empfehlungslinks verwenden jetzt ebenfalls die feste Markenadresse, unabhängig
davon, über welchen bisherigen Zugang ein Nutzer die App geöffnet hat. Online-
Einarbeitung und Handbuchquellen nennen den Markenlink und den offenen E-Mail-
Übergang. Vorhandene Rollen-PDFs wurden nicht neu erzeugt.

## Verifizierter Auth-Befund

Read-only-Prüfung über Supabase Auth GET /verify mit einem synthetischen,
ungültigen Token und deaktiviertem Folgen von Weiterleitungen. Es wurden keine
Konten angelegt, keine realen Tokens verwendet und keine E-Mails verschickt.

- Alte Bestätigungsadresse: HTTP 303 zur ausdrücklich angegebenen Adresse
  `https://pillig-koeln.de/auth/bestaetigen` mit `otp_expired`.
- Marken-Bestätigungsadresse: HTTP 303 zum bisherigen Standard
  `https://pillig-koeln.de` statt zum angefragten Markenpfad.
- Entsprechender Markenpfad `/passwort-neu`: ebenfalls Rückfall zum alten Standard.

Damit sind die neuen Rücksprünge aktuell nicht als wirksam erlaubt nachgewiesen.
Die funktionierenden alten Auth-Rücksprünge wurden deshalb nicht ersetzt.

## Noch erforderlich für vollständigen Wechsel

In Supabase Auth → URL Configuration die beiden genauen Markenpfade
`/auth/bestaetigen` und `/passwort-neu` erlauben. Die Einstellung ist unter
https://supabase.com/dashboard/project/bmsxecqzhfiazbcvcpgz/auth/url-configuration
erreichbar. Der freigegebene Connector bietet keine Auth-Konfigurationsänderung.

Anschließend die Frontend-Rücksprünge für Registrierung, erneute Bestätigung,
Passwort-Wiederherstellung und E-Mail-Änderung gemeinsam umstellen und prüfen.
Vor dem Ändern der globalen Site URL außerdem bestehende E-Mail-Vorlagen sowie
Einladungs- und Verwaltungsfunktionen auf deren explizite Linkziele prüfen.
Einladungs-/Abschluss-E-Mails der vorhandenen Serverfunktionen verwenden ebenfalls
noch die alte Adresse; ein neuer Redirect-Eintrag allein stellt sie nicht um.
Keine breite Ersetzung des Abschluss-/Löschdienstes für eine kosmetische Änderung.

Bei erstmaligem Adresswechsel neu anmelden; App-Installation und Push-Freigabe
sind an die jeweilige Adresse gebunden. Kundendaten und Benutzerkonten werden
weiter aus demselben Bestand geladen.

## Prüfung und Grenzen

Die bestehenden fünf Auth-Redirect-Tests und sieben Tests gerenderter öffentlicher
Routen sind bestanden. TypeScript, Produktionsbuild und Python-Syntaxprüfung der
Handbuchquelle sind erfolgreich. Ein echter E-Mail-Durchlauf und Geräte-/Browserabnahme bleiben offen.
Diese Teilumstellung ist keine Bestätigung eines vollständig markenneutralen
Anmeldewegs.
