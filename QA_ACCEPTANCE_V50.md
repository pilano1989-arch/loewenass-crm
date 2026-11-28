# V50 – Registrierung und Benutzerverwaltung

Stand: 13.10.2026. Ausgangspunkt: veröffentlichte V49.

## Beobachtete Ursachen

1. Die Sites-Benutzerverwaltung verlangte SUPABASE_SECRET_KEY, obwohl das Site-Projekt nur die öffentliche Supabase-Verbindung bereitstellte. Deshalb scheiterte die Aktion bereits vor der Benutzerprüfung mit „Die sichere Benutzerverwaltung ist noch nicht vollständig eingerichtet“.
2. Im Supabase-Auth-Protokoll des gemeldeten Zeitraums steht für /signup HTTP 200 mit user_repeated_signup. Die öffentliche Auth-Konfiguration bestätigt mailer_autoconfirm=false, disable_signup=false und email=true. Ein neutraler Erfolg bei wiederholter Anmeldung ist kein Nachweis eines neu erstellten Kontos oder einer versandten Bestätigung. Die Oberfläche stellte dies bisher trotzdem so dar. Für diese Diagnose wurden ausschließlich Betriebs-/Auth-Metadaten gelesen, keine Kundenakten oder SMTP-Passwörter.

## Änderungen

- Die vorhandenen privilegierten Benutzeraktionen laufen nun in der neuen Supabase Edge Function user-management. Die Sites-Route leitet nur öffentliche Konfiguration und das JWT des angemeldeten Aufrufers weiter. Kein zusätzlicher Service-Schlüssel auf Sites nötig.
- Jede Aktion prüft auth.getUser und die aktuelle aktive Rolle aus profiles. Backoffice darf Kunden, ausschließlich Admin darf Mitarbeiter verwalten. Mitarbeiteradressen können nicht als Kunden erneut eingeladen werden. Hauptadmin-/Selbstlöschschutz und Schutz vor Kundenlöschung über Mitarbeiteraktionen bleiben erhalten.
- Edge-Ausführung verlangt eu-central-1; Sites fordert Frankfurt ausdrücklich an. Fremde Origins, unbekannte Aktionen, falsche Methoden, fehlende Anmeldung und übergroße Anfragen werden abgewiesen.
- Einladungen und von Personal angeforderte Zugangslinks werden mit Auth generateLink erzeugt und über den bereits getesteten Hetzner-Adapter versendet. Passwort-/Tokenwerte erscheinen weder im Staff-API-Ergebnis noch in Protokolltexten. Links verwenden einen URL-Fragmentparameter, der nach erfolgreicher Verarbeitung entfernt wird.
- Die Kundenauswahl bietet „Zugangslink senden“ für vorhandene aktive Konten. Erzeugung und Versand bleiben serverseitig. Die atomare Versandbegrenzung erlaubt eine Anfrage je Empfänger pro Minute und maximal 20 je Mitarbeiter pro Stunde. Browserrollen können die zugrunde liegende Tabelle und RPC nicht direkt nutzen.
- Eine wiederholte Registrierung wird als „Registrierung angefragt“ mit Hinweis auf bestehende Konten dargestellt. „Bestätigung erneut anfordern“ verwendet die reguläre Supabase-Resend-API und deren Schutzmaßnahmen. Keine öffentliche Auflistung existierender Adressen.

## Nachweise und Grenzen

- 52 betroffene Prüfungen erfolgreich: 27 Benutzerverwaltung, 11 Linkverarbeitung, 7 Proxy-/Mail-/Datenbankprüfungen, 7 HTML-Routen. Rollen, deaktivierte Benutzer, bestehende Konten, Fehlerzustände, gesperrte Rollenwechsel, Wiederherstellungslinks und Versandbegrenzungen geprüft. Datenbanktest mit synthetischen Daten und echtem PostgreSQL-Code in PGlite.
- Produktionsbuild erfolgreich. Migration auth_mail_gate_v50 angewandt. user-management Edge-Version 1 aktiv.
- Live-Aufruf ohne Anmeldung in Frankfurt: HTTP 401 „Anmeldung erforderlich“, kein fehlender Sites-Serverschlüssel mehr. Der bekannte SMTP-Login und Posteingang der neutralen Testmail wurden zuvor in V48/V49 verifiziert und vom Nutzer bestätigt.
- Keine echte Einladung oder Passwortänderung im Rahmen dieser Reparatur ausgelöst. Der Anwender prüft jetzt den neu angeforderten Zugangslink des eigenen Testkunden und danach eine neue Einladung.
- Selbstregistrierung, deren Bestätigung/Resend sowie der öffentliche „Passwort vergessen“-Ablauf bleiben bei Supabase Auth. Dessen globale SMTP-Konfiguration wurde weder geändert noch als vollständig geprüft behauptet. Der beobachtete Wiederholungsfall belegt keinen Fehler beim SMTP-Versand an eine neue Adresse. Ein frischer Selbstregistrierungsfall mit neuer kontrollierter Adresse bleibt eine gesonderte Abnahme.
- Visuelle Browserabnahme nicht verfügbar; HTML-Routen und technische Abläufe geprüft. Keine pauschale Aussage über vollständige App-Abnahme oder DSGVO-Konformität.

## Nächster Testablauf

1. App neu laden und als Admin/Backoffice anmelden.
2. Vorhandenen Testkunden auswählen und einmal „Zugangslink senden“ klicken.
3. Posteingang/Spam prüfen, Link in einem separaten privaten Browserfenster öffnen, Passwort festlegen und Kundenanmeldung prüfen.
4. Neue Einladung mit einer anderen kontrollierten Adresse über „Kunden einladen“ testen; bestehenden Testkunden nicht doppelt anlegen.
5. Danach neue Selbstregistrierung mit einer weiteren kontrollierten Adresse prüfen; bei Versandfehler die Auth-SMTP-Konfiguration im Supabase-Dashboard prüfen, ohne das Passwort im Chat zu teilen.

## Quellen

- https://supabase.com/changelog.md
- https://supabase.com/docs/guides/auth/auth-smtp
- Installierte supabase-js/auth-js 2.113.0: dokumentierte generateLink-/inviteUserByEmail-Implementierung.
- https://supabase.com/docs/reference/javascript/auth-admin-generatelink
