# V55 — Bestehende Mitarbeiter bearbeiten

Stand: 14.10.2026. Bestehendes Sites-Projekt appgprj_6a9218d5b4a48191a399a1eeb9c7fd11; Frankfurt-Backend bmsxecqzhfiazbcvcpgz.

## Funktionsumfang

- Administration → Mitarbeiter & Zugänge → Bearbeiten (auch im Beraterverzeichnis). Name, E-Mail/Anmeldeadresse, Mobilnummer, Rolle, aktiv/gesperrt und Beraterauswahl in einer gemeinsamen Maske. Die Rolle Beratung bleibt gemäß bestehender Datenbankregel im Beraterverzeichnis; gesperrte Einträge sind nicht für neue Zuordnungen auswählbar.
- Mitarbeiterbearbeitung ausschließlich für aktive Administratoren. Backoffice, Berater und Kunden können den neuen Endpunkt nicht verwenden. Der echte Akteur wird serverseitig über Auth und das aktuelle Profil bestimmt; keine Autorisierung über Benutzermetadaten oder vom Browser übergebene Akteur-IDs.
- Hauptadministrator sowie eigener Zugriff sind gegen E-Mail-/Rollenänderung und Sperrung geschützt; Name und Mobilnummer bleiben bearbeitbar. Schutz auch im Backend. Kunden können nicht über diese Funktion zu Mitarbeitern werden.
- E-Mail-Änderung verlangt Wiederholung und Bestätigung der geprüften Zieladresse. Native Supabase-Admin-API aktualisiert die bestehende Auth-Identität mit derselben UUID. Keine direkte produktive SQL-Manipulation von Auth-Identitäten. Kein automatischer Zugangslink; vorhandene separate Aktion bleibt erhalten.
- Kurze, idempotente Bearbeitungsabsicht mit exaktem vorherigem Stand, Zielidentität und Zieladresse. Der Auth-Trigger übernimmt nur diese zuvor vom Administrator vorbereitete Änderung. Profil, staff_access, kaskadierende Kundenzuordnung, Sitzungswiderruf und Tagebucheintrag werden in derselben Transaktion abgeschlossen. Ohne vollständigen Abschluss keine Erfolgsmeldung. Alte Snapshots, belegte Adressen, abgelaufene Vorgänge und widersprüchliche Identitäten werden abgewiesen.
- Journal nennt ausführenden Administrator, betroffene Felder, Mitarbeiteridentität sowie alte/neue Rolle und Zugriff. Keine Passwörter, Hashes oder Tokens. Auditfehler rollen die gesamte Änderung zurück.
- Rollen-/Status-/Adressänderungen löschen Refresh-Tokens und Sitzungen des betroffenen Zugangs. Bereits ausgegebene Access-JWTs haben grundsätzlich ihre Restlaufzeit; die vorhandene Autorisierung prüft aktuelle Profilrollen und Aktivität. Keine Behauptung, dass ein JWT kryptografisch sofort ungültig wird.

## Prüfung

- 8 Datenbanktests gegen tatsächliche Migration und bestehende Profil-/Staff-Trigger: Kontaktdaten/Rollen, Auth-E-Mail-Transaktion, stabile IDs/Zuordnungen, Verzeichniseinträge ohne Auth-Konto, Browser-/Rollenverweigerung, Schutzregeln/Kollisionen/Paralleländerungen, Idempotenz, Ablauf, widerrufene Adminrechte, Audit-Rollback und bestehender Kunden-E-Mail-Weg.
- 15 API-Tests: Authentifizierung, Rollen, exakte Auth-Zielidentität, verifizierter Akteur, Frankfurt-Proxy, kein Mailversand, kein falscher Erfolg bei unklarem Ergebnis, Statusnachweis und ungültige/unbestätigte Eingaben.
- 1 Formulardatentest mit echten Listenzeilen einschließlich created_at: nur die sechs erlaubten Felder im Schreibbefehl, unveränderte Vergleichsdaten und normalisierte neue Werte.
- 27 bestehende Worker-Sicherheitstests und 16 Tests der Kunden-Zugangsdaten/Einladungen einschließlich Datenbank-Drosselung bestanden. 7 öffentliche HTML-Routen gerendert. Produktionsbuild erfolgreich.
- Migration 20261014084258_staff_edit_v55.sql erfolgreich angewendet. scripts/verify-staff-edit-v55.sql im laufenden Projekt erfolgreich: ausschließlich synthetische Konten, kein Mailversand; sämtliche Testdaten und Journaländerungen zurückgerollt. Identität, Zuordnung, Audit, Sitzungswiderruf, Rollen-/Statuswechsel, Idempotenz und Grants geprüft.
- Neue Funktionen nur service_role; öffentliche Wrapper sind SECURITY INVOKER, privilegierte Umsetzung im privaten Schema mit expliziter aktiver Adminprüfung. Privattabelle ohne direkte Clientberechtigung und mit RLS. Supabase-Sicherheitsberater nach Änderung unverändert: keine zusätzlichen Hinweise. Bestehende Hinweise bleiben offen, insbesondere nicht aktivierter Schutz gegen kompromittierte Passwörter; keine pauschale Sicherheits- oder DSGVO-Freigabe.
- user-management Edge Function Version 2 erfolgreich ACTIVE; vorherige entfernte Quellen waren identisch mit lokalem Ausgangsstand. Vorhandene SMTP-/Offboarding-Abhängigkeiten unverändert. Eigene Authentifizierung erhalten, verify_jwt weiterhin false wie zuvor.
- TypeScript: keine neuen Fehler in den geänderten Oberflächen. Projektweit bestehen fünf vorherige Fehler (admin-user-client generischer Rückgabetyp, consultation-notes BlobPart, Cloudflare-Typdeklarationen).

## Verbleibende Abnahme

Kein Browser-QA-Kanal verfügbar. Ein vollständiger echter Mitarbeiter-E-Mail-Wechsel mit anschließender Anmeldung wurde bewusst nicht an realen Konten durchgeführt. SQL-Transaktion und native Auth-API-Aufruf sind durch synthetische Datenbanktests bzw. HTTP-Mocks geprüft; eine echte Anmeldung ist dadurch nicht bewiesen.

1. Admin: Seite neu laden → Mitarbeiter & Zugänge → bei einem Testmitarbeiter Bearbeiten → Name/Mobilnummer speichern → erneut öffnen; Werte und Betriebstagebuch prüfen.
2. Optional mit eigenem Testmitarbeiter: geprüfte andere Mailadresse wiederholen/bestätigen → speichern → separaten Zugangslink senden → Anmeldung und vorhandene Zuordnungen prüfen. Keine realen Mitarbeiterdaten nur zu Testzwecken ändern.
3. Danach den pausierten Löschtest mit dem vom Nutzer bestätigten Testkunden pillig@pro-fina.de fortsetzen: Konto & Datenschutz → Nur App-Zugang löschen → Erklärungen bestätigen → Antrag absenden. Maklermandat nicht testweise kündigen.
4. Backoffice: Löschanträge → Testvorgang → Dokumentation/Prüfvermerk/Checkliste; danach Exportbereitstellung, Kunden- und Beratermail sowie Abruf prüfen. Erst nach bestätigtem Export und erfüllten Prüfungen endgültig abschließen; Tagebuch und gesperrten Zugang kontrollieren. Admin nur als Vertretung. Noch keine Löschung in V55 ausgeführt.
