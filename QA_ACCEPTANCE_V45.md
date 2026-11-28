# LöwenAss – strukturierter Test- und Abnahmeplan V45

Fortschreibung: [QA_ACCEPTANCE_V46.md](QA_ACCEPTANCE_V46.md) enthält den neueren
Prüfstand mit 153 Tests und den Nachweisen für Mandate, Empfehlungen, Löschabläufe
und weitere RPCs. Dieser vollständige Ablaufplan bleibt die gemeinsame Checkliste.

Stand: 12.10.2026. Prüfgrundlage: bestehendes Site-Projekt, Ausgangsversion 44
(Commit 392987e13274e52c33ef1e9ea3b68d001f467791), darauf aufbauende V45-Korrekturen.
Produktionsadresse: https://pillig-koeln.de

## Ergebnis dieser Prüfrunde

**128 automatisierte Tests bestanden, 0 Fehler, 0 übersprungen.** Build erfolgreich.
Gezielte ESLint-Prüfung aller geänderten JavaScript-/TypeScript-Dateien erfolgreich.
Die Testanzahl ist keine Aussage über den Anteil vollständig geprüfter Kundenabläufe.
Die App hat noch keine vollständige fachliche, Browser- oder Datenschutzabnahme.

Neu: 44 zusätzliche Tests gegenüber V44. Darunter 6 isolierte Datenbanktests mit
mehreren Rollen-/Zugriffsgegenproben, 9 Auth-Link-Tests, 24 Server-/API-Tests und
5 zusätzliche HTML-Einstiegsrouten. Der Gesamtlauf dauerte rund 64 Sekunden
ohne Build. Alle Schreiboperationen in Tests nutzten künstliche Daten, eine
lokale In-Memory-Datenbank oder simulierte HTTP-Antworten. Keine Test-E-Mails
wurden versandt und keine produktiven Kundendatensätze verändert.

### Gefundene und korrigierte Fehler

| Befund | Auswirkung | Korrektur und Nachweis |
|---|---|---|
| SEC-45-01: Breite Kontakt-UPDATE-Regel erlaubte Backoffice-Rollenänderungen; Mitarbeiter-API ließ Backoffice-Verwaltung zu | Rechte konnten über Datenbank oder Server erweitert werden | Datenbanktrigger schützt Rolle, Aktivstatus und E-Mail; Neuanlage nur Admin. Server schützt Mitarbeiteranlage, -löschung und Zugangslinks. Backoffice behält Kundenverwaltung und Kontaktpflege. Alter Fehler isoliert reproduziert, Gegenproben bestanden. |
| SEC-45-02: Dokumentenregel verglich c.customer_id mit sich selbst | Vertrag und Dokument konnten verschiedenen Kunden zugeordnet werden | Expliziter Vergleich mit contract_documents.customer_id bei INSERT und UPDATE. Alter Fehler reproduziert; falsche Zuordnung wird jetzt abgelehnt. Kundenzugriff auf fremde Dokumente im Test ausgeschlossen. |
| API-45-03: Ungültige JSON-Feldtypen oder null konnten Serverfehler verursachen | Unverständliche Fehler statt kontrollierter Ablehnung | Objekt-/Textprüfung, 400 statt Ausnahme; kein nachfolgender Schreibaufruf. |
| API-45-04: Mitarbeiter-Löschroute prüfte die Zielrolle nicht | Kundenkonto konnte am vorgesehenen Löschprozess vorbeigeführt werden | Kundenrolle wird abgelehnt; Hauptadmin, Selbstlöschung und fehlende Bestätigung zusätzlich getestet. |

Produktive Datenbankmigration: **20261012092420_harden_staff_and_document_writes_v45**.
Nach Anwendung bestätigt: Schutztrigger aktiv, INSERT-Regel verlangt Admin,
Dokumentenregeln enthalten die korrekte äußere Kundenreferenz. Ein erster
Übertragungsversuch scheiterte; vor dem erfolgreichen Wiederholungsversuch
wurde bestätigt, dass noch keine Änderung angewandt war.

Weitere Live-Metadatenprüfung: Alle Tabellen im Schema public haben RLS aktiviert.
Die drei Dokument-Buckets sind privat, auf PDF und 10 MiB begrenzt.
V44-Audit-Schreibfunktion bleibt für anon/authenticated gesperrt, service_role erlaubt.
Diese Metadaten allein beweisen keine vollständige Zugriffssicherheit.

## Bedeutung der Zustände

- **BESTANDEN-L**: isolierter ausführbarer Test, keine echte Browser-/Produktionsabnahme.
- **BESTANDEN-M**: produktive Konfiguration/Metadaten nur lesend nachgewiesen.
- **TEIL**: Teilaspekte belegt, gesamter Ablauf noch offen.
- **OFFEN**: kein ausreichender ausführbarer Nachweis in dieser Runde.
- **BLOCKIERT**: Voraussetzung fehlt; nie als bestanden zählen.

Für jeden Praxisfall erfassen: Datum, Prüfer, Version/Commit, Umgebung, Testrolle,
Testfall-ID, tatsächliches Ergebnis, erwartetes Ergebnis, Beleg ohne private Daten,
Fehler-ID/Schweregrad, Nachtest und Bereinigung. Kein Passwort, Token, echter
Kundeninhalt oder Gesundheitsdatum gehört ins Testprotokoll.

## 0. Vorbereitung und Durchführung

1. Getrennte Testumgebung oder ausdrücklich markierte Testkonten verwenden.
   Für irreversible Lösch-/Wiederherstellungstests ausschließlich eine isolierte Umgebung.
2. Rollen bereitstellen: Admin A, Backoffice B, Berater C, Kunde K1, Kunde K2,
   gesperrter Kunde K3; Berater C zunächst nur K1 zuordnen.
3. Eigene kontrollierte Testpostfächer verwenden. E-Mail-Versand erst nach
   Freigabe dieser Empfänger; keine Einladungen an echte Kunden als Test.
4. Fiktive Stammdaten, Verträge, Investment und eine harmlose Einseiten-PDF
   vorbereiten. Zusätzlich Nicht-PDF, leere Datei und Datei größer 10 MiB.
5. Desktop Chrome/Edge und Firefox, iPhone/Safari sowie Android/Chrome vorsehen.
   Getrennte Browserprofile für die Rollen, damit Sitzungen nicht vermischt werden.
6. Baseline/Backup und Wiederherstellungspunkt dokumentieren. Keine realen
   Kundenexporte als Testfixture verwenden.
7. Fälle in folgender Reihenfolge ausführen: Sicherheit und Auth → Kernabläufe →
   Investments → Kommunikation/Dokumente → Mandate/Empfehlungen/Löschung →
   Geräte/Fehlerfälle → Betrieb/Datenschutz → Nachtest/Freigabe.
8. Bei Fremdzugriff, unberechtigtem Schreiben oder Datenverlust den betroffenen
   Ablauf stoppen, Fehler isoliert reproduzieren und vor Fortsetzung korrigieren.

## 1. Anmeldung und Sitzung

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| AUTH-01 | Alle sechs öffentlichen Einstiegspfade direkt aufrufen | Erfolgreiche HTML-Antwort und LöwenAss-Seite | BESTANDEN-L; rendered-html |
| AUTH-02 | Testkunde registriert sich; Mail empfangen; Link öffnen; anmelden | Genau ein aktiver Zugang, richtige Rolle, korrekte Weiterleitung | OFFEN; echter E-Mail-/Browserablauf |
| AUTH-03 | Admin lädt Testkunden ein; Link öffnen; Passwort setzen | Einladung/Passwort/Anmeldung funktionieren zusammen | TEIL; Serveraufruf und Linklogik getestet, Versand offen |
| AUTH-04 | Code-, Token-Hash- und Token-Fragment-Links verarbeiten | Richtige Auth-Methode; Token nach Erfolg aus URL entfernt | BESTANDEN-L; auth-link-v45 |
| AUTH-05 | Abgelaufenen/fehlenden/ungültigen Link bei vorhandener Sitzung öffnen | Kein Linkerfolg durch bloße Altsitzung | BESTANDEN-L für Linkfunktion; Seitenzustand im Browser noch offen |
| AUTH-06 | Falsches Passwort; danach korrektes Passwort; schwaches/abweichendes neues Passwort | Verständliche Meldung; keine falsche Anmeldung; Passwortregeln serverseitig wirksam | OFFEN |
| AUTH-07 | Passwort zurücksetzen; Mail einmal verwenden; Link erneut verwenden | Neues Passwort wirksam; verbrauchter Link abgelehnt | TEIL; Linklogik/Redirects getestet, Gesamtablauf offen |
| AUTH-08 | Abmelden; Zurück-Taste; Seite neu laden; zweiter Tab; Sitzung ablaufen lassen | Keine geschützten Inhalte nach Logout; definierte Erneuerung | OFFEN |
| AUTH-09 | Konto während einer Sitzung sperren; erneutes Lesen und Schreiben | Datenbank/API verweigern weitere Zugriffe; UI zeigt Anmeldung/Sperre | TEIL; DB/API-Sperre getestet, UI-Reaktion offen |
| AUTH-10 | Unterbrochene Verbindung bei Login/Reset, danach erneut versuchen | Keine Endlosschleife oder doppelte Aktion; sinnvolle Fehlermeldung | OFFEN |

## 2. Rollen, Serverzugriff und Mitarbeiter

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| SEC-01 | Admin-API ohne Token, mit ungültigem Token, Kunde/Berater oder gesperrtem Personal aufrufen | 401/403 vor Schreiboperation | BESTANDEN-L; worker-security-v45 |
| SEC-02 | Backoffice ändert Rolle/Aktivstatus/E-Mail oder legt Admin an; direkt und über API | Keine Rechteerweiterung; Kontaktpflege bleibt möglich | BESTANDEN-L + Migration produktiv verifiziert |
| SEC-03 | Admin legt Mitarbeiter an und ändert Rolle | Erlaubte Aktion; verifizierter Actor im Auditaufruf | BESTANDEN-L; tatsächlicher Mailablauf offen |
| SEC-04 | Kunde K2 liest/ändert Vertrag oder Dokument von K1, auch mit bekannter UUID | Keine fremden Daten und keine Änderungen | BESTANDEN-L; access-boundaries-v45 |
| SEC-05 | Anonym die öffentliche Konfiguration abrufen | Nur URL/publishable key, kein serverseitiger Schlüssel; no-store | BESTANDEN-L |
| SEC-06 | Ungültige JSON-Typen, null, unbekannte API-Route senden | Kontrollierte 400/404-Antwort ohne Nebenwirkung | BESTANDEN-L |
| SEC-07 | Hauptadmin, eigenen Zugang oder Kunden über Mitarbeiter-Löschung löschen | Ablehnung; fehlende Bestätigung ebenfalls abgelehnt | BESTANDEN-L |
| SEC-08 | Audit-Schreibfunktion als anon/authenticated/service_role aufrufen | Nur Serverrolle darf schreiben | BESTANDEN-L + BESTANDEN-M; V44 |
| SEC-09 | Alle weiteren SECURITY-DEFINER-RPCs je Rolle, Eigentümer, Fremd-ID und Sperrstatus prüfen | Jede Funktion prüft ihre eigene Berechtigungsgrenze | TEIL; Investments/Audit geprüft, vollständige RPC-Matrix offen |
| SEC-10 | Öffentliche Formular-/RPC-Endpunkte wiederholt und mit übergroßen Eingaben auf isolierter Umgebung testen | Angemessene Begrenzung, kein Datenabfluss, kein Ressourcenmissbrauch | OFFEN; kein Lasttest auf Produktion |
| SEC-11 | Rollenwechsel/Sperre im Browser mit geöffneten Tabs beobachten | Oberfläche und Rechte reagieren konsistent; kein Wiederaufleben alter Rechte | OFFEN |
| SEC-12 | Quelle/Produktionskonfiguration/Grants abgleichen | Keine unerklärte Drift; notwendige Serverfunktionen bleiben nutzbar | TEIL; V44/V45 geprüft, gesamter historischer SQL-Stand offen |

## 3. Kunden, Stammdaten, Ziele und Verträge

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| CORE-01 | Leerer Testkunde meldet sich an; alle Menüpunkte durchgehen | Hilfreiche Leerzustände, keine erfundenen Werte, keine Verwaltungsdaten | OFFEN; echter Browser |
| CORE-02 | Kunde pflegt freigegebene Stammdaten; Admin/Backoffice korrigiert; neu laden | Nur erlaubte Felder änderbar, Werte korrekt gespeichert | TEIL; vorhandene Quellprüfungen, End-to-End offen |
| CORE-03 | Beratungsziele wählen/ändern; Investmentziel samt Bild wählen; erneut anmelden | Ziel und Bild bleiben korrekt zugeordnet; Ansicht verständlich | TEIL; Investment-Ziel-RPC getestet, Bedienablauf offen |
| CORE-04 | Vertrag anlegen/ändern, Zahlungsintervall/Datum/Betrag prüfen | Gültige Daten bleiben erhalten, negative/inkonsistente Angaben abgelehnt | TEIL; DB-Zugriffsgrenzen und Investmentvertrag getestet |
| CORE-05 | Eigentümerwechsel auf fremden Kunden und Kunden-Löschung eines Vertrags versuchen | Unerlaubte Änderung/Löschung verhindert | BESTANDEN-L; access-boundaries-v45 |
| CORE-06 | Listen filtern/suchen, Kunde wechseln, Detailseite schließen, zurück navigieren | Richtiger Kunde/Vertrag ohne veraltete Daten angezeigt | OFFEN |
| CORE-07 | Interne Notiz als Admin/Backoffice speichern; Kunden-/Beraterzugriff versuchen | Interne Informationen bleiben intern | TEIL; Quellprüfung vorhanden, umfassender Laufzeittest offen |
| CORE-08 | Beratungsgespräch und Freigabe/Unterlagen pflegen, danach Kundenansicht vergleichen | Nur vorgesehene freigegebene Inhalte sichtbar | TEIL; V32-Quelltests, End-to-End offen |

## 4. Investments und Fondsdaten

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| INV-01 | Versicherung und Depot mit gültigen/ungültigen Angaben speichern | Korrektes Modell, atomare Speicherung, keine Teil-Datensätze | BESTANDEN-L; investment-save-v39 / form-v39 |
| INV-02 | Aufteilung unvollständig, doppelt, negativ oder nicht 100 % absenden | Fehler ohne Teiländerung | BESTANDEN-L; Investment-DB-Suite |
| INV-03 | Sparbeitrag/Intervall ab Datum ändern; Monatsgrenzen und Wiederholung prüfen | Zeitlich richtige Beitragsentwicklung, keine Doppelbuchung | BESTANDEN-L; v40/v41 |
| INV-04 | Kunde versucht Monatswerte/Beitragshistorie fremder Konten zu verändern | Berechtigungsgrenzen greifen | BESTANDEN-L; v39/v41 |
| INV-05 | Modellwerte, Kosten, Auszahlung und Rendite anhand fester Rechenbeispiele vergleichen | Nachvollziehbare Ergebnisse, keine Garantiezusage | BESTANDEN-L; v31/v37/v40; fachliche Freigabe offen |
| INV-06 | Monatsimport mit fehlendem/falschem/futuristischem Paket und Wiederholung ausführen | Keine Schätzung oder doppelte Verarbeitung; validiertes Archiv | BESTANDEN-L; v38/v41 |
| INV-07 | Vier Fonds je aktueller Monat/Jahr, Vorjahr, 5/10 Jahre ansehen | Unabhängige Auswahl; echte Zeiträume; keine falsche 0 bei Datenlücke | BESTANDEN-L; fund-history-v42; Browserbedienung offen |
| INV-08 | Quellen fehlen/antworten falsch, Cache läuft aus, Fremd-ISIN anfordern | Validierung/Fallback transparent, nur erlaubte Fonds | BESTANDEN-L; fund-history-v42 |
| INV-09 | Kundenübersicht vergleichen mit Admin-/Backoffice-Ansicht | Rohbewertungsfelder verborgen; Entwicklung und Ziel verständlich | TEIL; SSR geprüft, Alltagstest offen |
| INV-10 | Nächsten echten Monatswechsel und Statusjob beobachten | Passender Bewertungsmonat, nachvollziehbarer Importstatus, keine Kundenwerte ohne Beleg | OFFEN für nächsten Wechsel; bisheriger Septemberlauf zuvor nachgewiesen |
| INV-11 | Anbieterhistorie/NAV vs Börsenkurs/Ausschüttungen/Währung fachlich prüfen | Beschriftung und Berechnungsbasis passen; keine Verwechslung mit persönlicher Rendite | TEIL; Parser/Serien geprüft, fachliche Abnahme offen |

## 5. Dokumente und Nachrichten

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| DOC-01 | Dokument mit fremder Kundenzuordnung an Vertrag hängen/umhängen | INSERT und UPDATE werden abgelehnt | BESTANDEN-L + produktive Policy verifiziert |
| DOC-02 | Test-PDF hochladen, ansehen, herunterladen, ersetzen, löschen | Inhalt/Name stimmen; Fehler erzeugen keine verwaisten Referenzen | OFFEN; Storage-End-to-End |
| DOC-03 | Nicht-PDF, leere Datei, übergroße Datei und falschen Inhalt testen | Verständliche Ablehnung; Dateityp nicht nur über Endung prüfen | TEIL; Bucket-Metadaten belegt, Upload-/Inhaltsprüfung offen |
| DOC-04 | URL ohne Login, mit fremdem Konto und nach Ablauf der signierten URL öffnen | Kein dauerhafter öffentlicher Zugriff; Ablauf wirksam | TEIL; private Buckets belegt, echte URLs offen |
| CHAT-01 | K1 schreibt; K2 versucht Lesen/Schreiben; C antwortet; Zuordnung entfernen | Nur berechtigte Teilnehmer; Entzug wirkt | BESTANDEN-L; access-boundaries-v45 |
| CHAT-02 | Sender-ID/-Rolle fälschen; Nachricht nachträglich ändern | Sender wird serverseitig bestimmt; Änderung verboten | BESTANDEN-L |
| CHAT-03 | Zwei Browser gleichzeitig, ungelesen/gelesen, Hinweiszähler, Neuverbinden testen | Konsistente Anzeige, keine doppelte Nachricht | OFFEN |
| CHAT-04 | Kunden-/Berateransicht auf Systemhinweise und fremde Konversationsvorschauen prüfen | Keine internen/fremden Inhalte | TEIL; Tabellenzugriff teilweise getestet, alle Chat-RPCs offen |

## 6. Mandate, Empfehlungen und Kontolebenszyklus

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| MAN-01 | Nicht freigegebenes Mandat als Kunde öffnen | Pilot-/Freigabestatus eindeutig, keine unzulässige Abschlussmöglichkeit | OFFEN |
| MAN-02 | Freigegebene Vorlage bereitstellen, lesen, bestätigen; Beleg erneut öffnen | Vollständige Dokumentation, richtige Vorlage/Version/Zeitpunkte | OFFEN; nur isoliert und nach rechtlicher Freigabe |
| MAN-03 | Finales Mandat ändern, fremdes Mandat abrufen, Widerruf/Kündigung durchspielen | Unveränderbarkeit, Eigentümerschutz, korrekter Status | OFFEN; Datenbank- und End-to-End-Test fehlen |
| REF-01 | Empfehlungscode öffnen; gültige Anmeldung mit Einwilligung senden | Richtige Zuordnung, kein öffentlicher Zugriff auf Kontaktliste | OFFEN; Code-Seite rendert, RPC-Funktionstest fehlt |
| REF-02 | Ungültiger Code, fehlende Einwilligung, doppelte Empfehlung, fremde Kontaktdatenabfrage | Saubere Ablehnung/Duplikatregel, kein Datenleck | OFFEN |
| REF-03 | Empfehlungsstatus/Prämienstufe ändern und Kundenansicht prüfen | Prämie nach tatsächlicher Regel genau einmal, keine unbeabsichtigte Auszahlung | OFFEN |
| LIFE-01 | Testkunde stellt Löschantrag, bricht ab, stellt erneut; Admin prüft | Korrekte Fristen/Status/Bestätigungen, nur eigener Antrag | OFFEN |
| LIFE-02 | Fällige Testlöschung mit Dokumenten/Investments/Chat/Empfehlungen ausführen | Daten und Dateien gemäß abgestimmter Regel gelöscht/gesperrt/archiviert | OFFEN; ausschließlich isolierte Umgebung |
| LIFE-03 | Aufbewahrungsgrund, Archivzugriff und Ablaufdatum prüfen | Erforderliche Aufbewahrung und Zugriff nachvollziehbar; keine unbegrenzte Vorratshaltung | OFFEN; fachlich/rechtlich festzulegen |
| LIFE-04 | Auskunft/Export/Berichtigung für Testperson ausführen | Vollständige, verständliche und sicher übergebene Daten | OFFEN |
| LIFE-05 | Testdaten nach Abnahme bereinigen und kontrollieren | Keine Testkonten/-dateien in produktiven Listen, Bereinigung dokumentiert | OFFEN |

## 7. Bedienbarkeit, mobile Geräte und Fehlerverhalten

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| UX-01 | Alle Kundenaufgaben auf 360px, Tablet und Desktop durchführen | Keine abgeschnittenen Felder/Buttons, klare Navigation | OFFEN; keine echte Browserprüfung dieser Runde |
| UX-02 | Kunde ohne Erklärung: Stand finden, Fondszeitraum wechseln, Ziel setzen, Dokument öffnen | Wenige verständliche Schritte, klare Begriffe; Beobachtungen protokollieren | OFFEN; moderierter Kundentest |
| UX-03 | Tastatur, Fokus, Dialogschließen, Screenreader, 200-%-Zoom prüfen | Bedienbarkeit ohne Maus, zugängliche Beschriftung/Fehlermeldungen | TEIL; einzelne SSR-/Komponententests, praktische Abnahme offen |
| UX-04 | PWA auf iOS/Android installieren, starten, aktualisieren, abmelden | Richtiger Startpfad, neue Version erreichbar, keine privaten Offline-Reste | OFFEN |
| UX-05 | Offline, langsames Netz, Supabase-/Fondsdatenfehler simulieren | Verständliche Zustände, keine falsche Erfolgsmeldung | TEIL; Fonds-API getestet, übrige Abläufe offen |
| UX-06 | Doppelklick, paralleles Speichern, veraltete Ansicht, Abbruch beim Upload | Keine unbemerkte Überschreibung/Doppelanlage oder verlorenen Daten | TEIL; Investment-RPC atomar/idempotent, übrige Module offen |
| UX-07 | Lange Namen, Umlaute, Sonderzeichen, HTML-/Skripttext eingeben | Korrekte Darstellung, keine Ausführung injizierten Codes | OFFEN |

## 8. Betrieb, Datenschutz und Freigabe

| ID | Schritte | Erwartetes Ergebnis | Stand / Nachweis |
|---|---|---|---|
| OPS-01 | Vollständige Suite mit Datenbankengine und Build ausführen | Alle Tests bestanden, kein Skip | BESTANDEN-L; 128/128 |
| OPS-02 | RLS und private Buckets produktiv nur lesend prüfen | Keine öffentliche Datentabelle ohne RLS; Dateibuckets privat | BESTANDEN-M; keine vollständige Policy-Abnahme |
| OPS-03 | Security-Advisor-Befunde einzeln prüfen und entscheiden | Keine unbehandelte kritische Berechtigungslücke | TEIL; offene Befunde unten |
| OPS-04 | Wiederherstellung von DB + Dateien in separater Umgebung durchführen | Nutzbarer Wiederanlauf; dokumentierte Wiederherstellungszeit/-grenze | OFFEN |
| OPS-05 | Monitoring, Fehlermeldungen, Jobausfall, Benachrichtigungsweg prüfen | Ausfälle werden erkannt, Zuständigkeit und Reaktion geklärt | OFFEN |
| OPS-06 | Last-/Grenzwerttest mit repräsentativen fiktiven Daten durchführen | Vereinbarte Antwortzeiten, keine Quotenüberraschung | OFFEN; erst Umgebung/Zielwerte festlegen |
| PRIV-01 | AVV, Unterauftragnehmer, Verarbeitungsverzeichnis, Rechtsgrundlagen, Informationspflichten prüfen | Portal und tatsächliche Dienstleister vollständig dokumentiert | OFFEN; nicht durch Frankfurt-Hosting oder Tests allein erfüllt |
| PRIV-02 | Lösch-/Aufbewahrungsfristen, Betroffenenrechte, Zugriffsprozess, Vorfallablauf nachweisen | Zuständigkeiten und praktische Ausführung dokumentiert | OFFEN |
| REL-01 | Korrekturen nachtesten, exakten Quellstand veröffentlichen, Erfolg verifizieren | Gleicher getesteter Commit und gespeicherte Site-Version | Veröffentlichung separat durch Sites-Ergebnis nachweisen |
| REL-02 | P0/P1-Befunde schließen, offene Risiken bewerten, fachliche Abnahme protokollieren | Bewusste Freigabe durch verantwortliche Stelle | OFFEN; keine Vollfreigabe aus diesem Bericht |

## Noch offene technische Befunde und Priorität

1. **P1: Vollständige RPC-Prüfung**, besonders Betriebstagebuch-Zugriffe und
   öffentliche Empfehlungsfunktion. Der aktuelle Advisor meldet fünf anonym
   und 19 für angemeldete Nutzer aufrufbare SECURITY-DEFINER-Funktionen.
   Öffentliche Empfehlungen können beabsichtigt sein; Erreichbarkeit allein
   beweist keine Lücke. Passwortschutz, Rollenprüfung, Datenumfang und
   Missbrauchsbegrenzung müssen pro Funktion ausführbar geprüft werden.
   [Supabase-Hinweis](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
2. **P1: Passwortschutz gegen bekannte kompromittierte Passwörter ist deaktiviert.**
   Aktivierung und verfügbare Projektoptionen prüfen; keine erfolgte Aktivierung behauptet.
   [Supabase-Hinweis](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
3. **P1: Mandat-, Empfehlungs- und Löschprozesse** benötigen isolierte ausführbare
   Funktionsprüfungen und danach Praxisabnahme. Diese Runde hat sie nicht durchlaufen.
4. **P2: pg_net im public-Schema**. Abhängigkeiten des laufenden Fondsjobs prüfen,
   bevor eine Verschiebung geplant wird.
   [Supabase-Hinweis](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public)
5. Drei Hinweise „RLS ohne Policy“ (Migrationstabelle, Chat-Lesestand, Betriebstagebuch)
   können wegen RPC-only-Zugriff beabsichtigt sein. Nicht pauschal Policies öffnen.
   [Supabase-Hinweis](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
6. Auth-Seiten einschließlich Seitenzustand nach ungültigem Link und bestehender
   Sitzung müssen im Browser geprüft werden; ein Test der Hilfsfunktion allein
   beweist nicht den gesamten React-Lebenszyklus.
7. Gemeinsame fachliche Prüfung der Fondsansichten: Fidelity-Verlauf ist als
   Börsenkurs Stuttgart beschriftet, Monatsbewertung verwendet separat NAV.
   Xtrackers besitzt keine volle zehnjährige Fondshistorie. Diese Unterschiede
   müssen für Kunden verständlich bleiben.

## Reproduzierbare technische Ausführung

Node gemäß package.json, installierte Projektabhängigkeiten und PGlite 0.5.8
bereitstellen. Den absoluten ESM-Einstieg der isolierten Testengine setzen:

```sh
LOEWENASS_PGLITE_MODULE=/ABSOLUTER/PFAD/node_modules/@electric-sql/pglite/dist/index.js npm run test:acceptance
```

Der Abnahmelauf bricht ab, wenn die Testengine fehlt; er baut die App und führt
alle Testdateien seriell aus. Ein normales npm test ohne Engine überspringt
bestehende optionale DB-Tests und ersetzt deshalb keinen vollständigen Abnahmelauf.
Live-Supabase-Zugangsdaten sind für diese Suite weder nötig noch vorgesehen.

Nachweise: tests/access-boundaries-v45.test.mjs, tests/auth-link-v45.test.mjs,
tests/worker-security-v45.test.mjs, tests/rendered-html.test.mjs und die bisherigen
Investment-/Audit-/UI-Suiten. Live-Nachweise dieser Runde sind ausschließlich
Schema-/Policy-/Grant-/Bucket-Metadaten und die bestätigte Migration.

## Nächster konkreter Abnahmeblock

Zuerst die noch offenen RPC-/Mandat-/Empfehlungs-/Löschtests isoliert erweitern.
Danach den zusammenhängenden Praxislauf durchführen:
Einladung → Mail → Aktivierung → Anmeldung → Stammdaten → Vertrag → PDF →
Investment/Ziel → Chat → Logout → Passwort-Reset. Anschließend denselben Lauf
mit Backoffice/Berater und den Gegenproben für K2/K3 durchführen.

Dafür benötigt werden kontrollierte Testpostfächer, eindeutig gekennzeichnete
Testkonten und ein ausführbarer Browserzugang. In dieser Umgebung ist die
vom Sites-Skill vorgeschriebene control-browser-Funktion nicht verfügbar.
Der Sites-Skill verlangt in diesem Fall, Browser-QA auszulassen und keinen
alternativen Browserweg zu improvisieren. Deshalb sind Klickabläufe,
E-Mail-Zustellung und echte Mobilgeräte ausdrücklich noch nicht abgenommen.

Freigaberegel: Keine unbehandelte kritische/hohe Sicherheitslücke, alle
kritischen Kundenabläufe mit Beleg bestanden, Wiederherstellung praktisch
geprüft und fachliche/datenschutzbezogene Zuständigkeiten bestätigt.

