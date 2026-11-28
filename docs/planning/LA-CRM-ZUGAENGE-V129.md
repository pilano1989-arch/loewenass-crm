# LA-CRM · Gemeinsame Basis und getrennte Zugänge

Stand: 15.11.2026 · Zielversion 129.

## Gewählte Adressen

| Zweck | Adresse |
| --- | --- |
| Basis | https://loewenass.pillig-koeln.de |
| Kunden anmelden | https://loewenass.pillig-koeln.de/app/login |
| Kunden registrieren | https://loewenass.pillig-koeln.de/app/registrierung |
| CRM anmelden | https://loewenass.pillig-koeln.de/crm/partner |
| Partner aktivieren | https://loewenass.pillig-koeln.de/crm/partner/registrierung |

Der Nutzer hat den sichtbaren Domainbestandteil `pillig-koeln.de` akzeptiert.
Partnerkonten entstehen beim Kick-off über die bestehende berechtigte Kontoanlage.
Die Partner-Aktivierung benötigt eine gültige persönliche Einladung und ein
aktives Admin-/Backoffice-/VP-Profil. Kein öffentlicher Aufruf vergibt Rollen.
Die Kundenregistrierung bleibt der vorhandene Kundenprozess.

## DNS und Auth tatsächlich eingerichtet

Die GMX-DNS-Verwaltung wurde im bestehenden Konto aufgerufen. Zuerst wurden die
drei ausdrücklich gewünschten Einträge der Zwischenadresse `loewenass-app`
gespeichert. Nach der neuen Nutzerentscheidung wurden drei weitere Einträge
für `loewenass` ergänzt und gemeinsam gespeichert. Der Bestand wuchs von 15 auf
21 Einträge; die vorhandenen Hauptdomain-/Mail-/Nameserver-Einträge blieben erhalten.
Die GMX-Liste zeigte anschließend keine ungespeicherten neuen Einträge mehr.
Kein zusätzliches Hosting-/SSL-Paket und kein Domainkauf wurde bestellt.

| Typ | Name innerhalb pillig-koeln.de | TTL | Wert |
| --- | --- | --- | --- |
| CNAME | loewenass | 86400 | custom-domains.chatgpt.site. |
| TXT | _openai-site-verification.loewenass | 3600 | openai-site-verification=4mtuRm1USiuaEoMnze_2TqvaN_fIw0APojcmvZKtce8 |
| TXT | _cf-custom-hostname.loewenass | 3600 | 7d175b64-7551-48c0-9459-0e92afabe739 |

Die native Domainprüfung bestätigt `active` für Domain, Provider und TLS.
Supabase Auth Site URL wurde auf `https://loewenass.pillig-koeln.de` gesetzt.
Vier neue genaue Rücksprünge wurden ergänzt: `/auth/bestaetigen`, `/aktivieren`,
`/passwort-neu`, `/crm/partner/registrierung`. Nach Neuladen waren die neue Site URL
und alle vier Einträge sichtbar; die drei alten Rücksprünge bleiben bestehen.

Read-only-GET-Prüfungen mit synthetischem ungültigem Token liefern für die neue
Bestätigungs-, Passwort- und Partner-Aktivierungsadresse jeweils HTTP 303 zum
ausdrücklich gewünschten neuen Pfad. Es wurden dafür weder echte Konten noch
E-Mails erzeugt.

## Umsetzung im Quellstand

- Die vier neuen Pfade verwenden die bestehende Kunden-App, Registrierung und
  Passwort-Aktivierung. Alte Pfade funktionieren weiter.
- Die bestehende Rollensteuerung erkennt `/crm/partner` als CRM. Mitarbeiter
  gelangen dorthin einschließlich ihrer fachlichen Deep Links; Kunden werden
  aus dem CRM zur Kundenanmeldung geführt. Die persönliche PIN bleibt Teil der
  unveränderten Mitarbeiteranmeldung.
- Die Partner-Aktivierung prüft den tatsächlichen Auth-Link, die serverbestätigte
  Identität und das aktive Mitarbeiterprofil. Eine gespeicherte Sitzung allein
  akzeptiert keinen fehlenden oder abgelaufenen Link. Ein Konto-/Sitzungswechsel
  wird vor der Passwortänderung erneut geprüft.
- Kundenregistrierung, Bestätigung, Passwort-Wiederherstellung und E-Mail-Änderung
  verwenden die neue Basis. Die Einladungsfunktion ist gezielt für das neue
  Partnerziel angepasst und nach ausdrücklicher Freigabe separat veröffentlicht.
- Für den bisherigen Abschlussdienst wird ein enger gleicher-Origin-Workerpfad
  verwendet. Er reicht nur den vorhandenen Benutzer-Token und den öffentlichen
  Projektschlüssel an den unveränderten Dienst weiter. Dessen bestehende
  Rollen-/Auftragsprüfungen bleiben maßgeblich; es gibt keinen Service-Key im
  Worker. Fremde Origins, fehlende Anmeldung und übergroße Daten werden vorher
  abgelehnt. Kein erneutes Deployment des Abschluss-/Löschdienstes.
- Öffentliche bestehende Archivlinks behalten ihren bisherigen Token-/Code-Weg.
  Ihre E-Mail-Texte und Linkziele werden mit dieser Veröffentlichung nicht ersetzt.
- Online-Einarbeitung und Handbuchquellen enthalten die neuen Zugänge. Vorhandene
  Rollen-PDFs wurden nicht neu erzeugt. Keine technische Release-/DNS-Änderung
  ins Betriebstagebuch schreiben.

## Prüfung und Abnahme

60 automatisierte Identitäts-/Rollen-, Routing-, Proxy-, Auth-Link- und Datenbank-
prüfungen sind bestanden, ohne übersprungene Tests. Hinzu kommen elf bestandene
Prüfungen gerenderter HTML-Seiten. TypeScript, Produktionsbuild und die Python-
Syntaxprüfung der Handbuchquelle sind erfolgreich.
Die Prüfungen legen keine echten Konten an und versenden keine E-Mails.
Ein tatsächlicher Registrierungs-/Einladungsdurchlauf sowie App-Installation und
Push auf echten Geräten bleiben als Nutzerabnahme offen. Beim ersten Wechsel der
Adresse erneut anmelden; lokale Installation und Push sind an den Origin gebunden.

## Veröffentlichungsstand

Site-Version **129** ist veröffentlicht, Quellcommit
`96b65fc92e7e5e46a7cba728a09661bf78989224`, Runtime-Revision **2**.
Kundenakten, Finanzmodelle und Dokumentenbestände benötigen keine Datenmigration.

Die Einladungsfunktion `user-management` ist nach ausdrücklicher Nutzerfreigabe
in **Version 5 ACTIVE** veröffentlicht. Der native Rückabruf bestätigt sämtliche
elf Dateien bytegleich zum zuvor geprüften Veröffentlichungspaket.

Die Änderung betrifft ausschließlich zwei Dateien: `user-management/admin-api.ts`
gibt den vorhandenen geprüften Einladungstyp weiter; `user-management/auth-mail.mjs`
richtet die erzeugten persönlichen E-Mail-Links auf die neue Basis und für neue
Partner-Einladungen auf `/crm/partner/registrierung` aus. Neun weitere Bundle-Dateien
sind bytegleich zur zuvor aktiven Version 4. Der vorhandene Gateway-Modus und die
eigenen Benutzer-/Rollenprüfungen werden nicht verändert.

Die vorherige automatische Freigabeprüfung hatte den vollständigen privilegierten
Funktionsupload zunächst abgelehnt. Nach Erläuterung dieses Umfangs hat der Nutzer
die Veröffentlichung ausdrücklich freigegeben. Es wurde derselbe native
Veröffentlichungsweg verwendet; kein alternativer Weg zur Umgehung der Ablehnung.

Neue automatische Partner-Einladungen enthalten jetzt den persönlichen einmaligen
Aktivierungslink auf der neuen Basis. Kunden-Einladungen verwenden dort weiterhin
`/aktivieren`, administrativ angeforderte Wiederherstellungslinks `/passwort-neu`.
Die reine öffentliche Partneradresse erstellt kein Mitarbeiterkonto; Kontoanlage
und Rollenfreigabe erfolgen weiterhin über den vorhandenen berechtigten Prozess.
Bereits versandte Einladungen behalten ihre damaligen Links und bleiben über die
beibehaltenen alten Rücksprünge kompatibel. Die unveränderten Archiv-/Abschluss-
E-Mails des separaten Abschlussdienstes sind von dieser Veröffentlichung nicht
erfasst. Es wurde kein echter Einladungsversand ausgelöst; der persönliche
Einladungs-/Registrierungsdurchlauf bleibt als Nutzerabnahme offen.

## Grenze der automatischen Live-Prüfung

Die direkten automatisierten GET-Aufrufe der vier neuen Adressen aus der
Ausführungsumgebung wurden mit HTTP 403 von Cloudflare (Fehler 1010) abgewiesen.
Ein Kontrollaufruf der bereits zuvor bestehenden Hauptdomain erhielt denselben
Cloudflare-Block. Es wurden keine Browser-/Fingerprint-/Netzwerk-Umgehungen
versucht. Die native Domain-/TLS-Aktivierung, erfolgreiche Veröffentlichung und
elf lokalen SSR-Routenprüfungen sind bestätigt; die tatsächliche Anmeldung im
normalen Kunden-/VP-Browser ist dadurch nicht als abgenommen ausgewiesen.
Die geprüften aktuellen Worker-Fehlerlogs enthalten keine Fehler dieser vier
neuen Einstiegsrouten. Dies ersetzt keine Live-Browserabnahme.
