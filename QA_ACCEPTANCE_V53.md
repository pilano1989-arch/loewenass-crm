# V53 — Zugangsdaten im Kundenkonto

Stand: 14.10.2026. Bestehendes Sites-Projekt `appgprj_6a9218d5b4a48191a399a1eeb9c7fd11`.

## Umsetzung

- Unter Konto & Datenschutz gibt es getrennte Formulare für E-Mail-Adresse und Passwort. Aktuelles Passwort wird über eine frische Auth-Anmeldung geprüft; anschließend wird ausschließlich die verifizierte aktuelle Auth-Identität geändert.
- Die App liest die aktuelle Auth-Adresse und ausstehende Adresse. Änderungen werden ausschließlich über Supabase Auth ausgeführt, nicht über editierbare Profil- oder Metadatenfelder. Passwortminimum 10 Zeichen und Wiederholung, gleiche Passwörter/Adressen sowie falsche Konten werden abgefangen. Bei zusätzlicher Auth-Anforderung wird ein Reauthentifizierungscode unterstützt.
- E-Mail-Änderung verwendet den bereits vorhandenen Bestätigungsweg auf https://pillig-koeln.de/auth/bestaetigen. Ausstehende Doppelbestätigung wird als Zwischenstand behandelt; ein Link ohne neue Sitzung bestätigt keinen vollständigen Abschluss. Fehler im URL-Fragment werden vor Tokens ausgewertet. Die UI erläutert beide Postfächer und unveränderte Anmeldung bis zur vollständigen Bestätigung.
- Auth-Profil-Synchronisierung nach endgültiger Adressänderung erhält Rolle, Aktivität, Namen, Kundennummer und Zuordnungen. Kunden können durch Wechsel auf eine Adresse aus staff_access keine Mitarbeiterrechte erhalten. Inaktive Konten und eigenständige Mitarbeiter-Adressänderungen werden abgewiesen. Initiale explizite Mitarbeiterbereitstellung bleibt erhalten.
- Bestätigte Adressänderung und beobachtete Passwortänderung werden atomar im Betriebstagebuch vermerkt. Keine Passwörter, Hashes, Bestätigungscodes oder Tokens werden in dessen Inhalte übernommen. Auth-Akteur nur aus tatsächlich vorhandenem Auth-Kontext, andernfalls System; keine erfundene Bearbeiteridentität.
- „Verträge“ heißt für Kunden nun „Verträge & Dokumente“. Die Beschreibung erklärt: Vertrag öffnen für zugehörige Dokumente; unterschriebenes Maklermandat im eigenen Bereich. Kein zusätzlicher leerer Dokumentreiter.
- Profilanzeige wird bei geänderter Auth-Adresse aktualisiert, ohne bei jedem Token-Refresh den gesamten Kundenbereich neu einzuhängen.

## Prüfung

- 36 automatisierte Tests für neue Zugangsdatenlogik und tatsächliche Datenbankmigration, bestehende Auth-Links, neue zweistufige E-Mail-Bestätigung, offizielle Redirects sowie administrativen Mailweg einschließlich Datenbank-Drosselung bestanden.
- 27 bestehende Worker-Sicherheitstests bestanden, alle 7 öffentlichen HTML-Routen gerendert, Produktionsbuild erfolgreich.
- Veraltete Redirect-Testreferenz von worker/index.ts auf tatsächliche Implementierungen in user-management umgestellt; neuer Kundenpfad mit geprüft.
- Supabase-Migration `20261014070357_account_credentials_v53.sql` erfolgreich angewendet. Synthetischer Live-Test für Registrierung, ausstehende/bestätigte E-Mail, unveränderte Kundenrolle, geheimnisfreie Passwortprotokollierung und Sperre inaktiver Konten erfolgreich; sämtliche Teständerungen zurückgerollt. Keine echten Zugangsdaten verändert und keine Testmails versandt.
- Sicherheitsberater: gleiche Kategorien und Anzahlen wie vor der Änderung; keine zusätzlichen Hinweise. Vorhandene Hinweise bleiben offen, unter anderem nicht aktivierter Schutz gegen kompromittierte Passwörter. Keine allgemeine Sicherheitsfreigabe.
- TypeScript-Prüfung: neue/geänderte Funktionen ohne verbleibenden Befund. Projektweiter Lauf bleibt durch fünf vorhandene Befunde blockiert: generischer Rückgabetyp in admin-user-client.ts, BlobPart in consultation-notes.tsx und Cloudflare-Typdeklarationen in db/index.ts bzw. worker/index.ts. Produktionsbuild und ausführbare Tests sind erfolgreich. Den PromiseLike/finally-Befund im angefassten AuthGate behoben.

## Abnahme und nächster Ablauf

Nutzerrückmeldung 14.10.2026: neue Registrierung, Bestätigungsmail und Anmeldung erfolgreich; übrige Kundenbereiche funktionieren. Dokumente wurden bisher nicht als Reiter gefunden, daher eindeutigerer Menüname und Wegbeschreibung.

Noch offen: echte Browser-/Mailprobe der neuen Passwort- und E-Mail-Änderung. Kein Browser-QA-Kanal verfügbar. Posteingang, beide Bestätigungslinks und erneute Anmeldung werden nicht durch lokale Mocks oder den SQL-Test bewiesen. Auth-Anbieterkonfiguration nicht gelockert; bestehende Bestätigungsregeln und Rate-Limits gelten weiter.

Danach Löschtest mit dem ausdrücklich benannten Testkonto:
1. Kunde: Konto & Datenschutz → Nur App-Zugang löschen → Erklärungen bestätigen → Antrag absenden. Das Maklermandat nicht testweise kündigen.
2. Backoffice (Admin nur Vertretung): Löschanträge → Testvorgang → Dokumentation; begründeten Prüfvermerk, Wiedervorlage und Berichtigung prüfen. Noch keine erfundenen fachlichen Bestätigungen eintragen.
3. Danach tatsächlichen Export, Empfänger, Versandannahme und Mindestfrist prüfen, bevor die Zugangsdeaktivierung freigegeben wird. Vollständige spätere Datenlöschung bleibt separat zu behandeln.
