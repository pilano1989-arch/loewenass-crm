# LöwenAss – Abnahmefortschritt V46

Stand: 12.10.2026. Ausgangspunkt: Version 45 / Commit
69b9ea0c39430daf8033f8abbbf67c331c385380.
Der vollständige Ablaufplan steht in [QA_ACCEPTANCE_V45.md](QA_ACCEPTANCE_V45.md).
Diese Fortschreibung ersetzt die dortigen offenen Nachweise für die unten genannten
Teilprüfungen. Alle übrigen offenen Browser-, Betriebs- und Datenschutzprüfungen
bleiben offen.

## Ergebnis

**153 Tests bestanden, 0 fehlgeschlagen, 0 übersprungen; Build erfolgreich.**
25 neue automatisierte Tests (16 Lebenszyklus- und 9 RPC-/Migrationstests).
Der abschließende Testlauf dauerte rund 107 Sekunden ohne Build.
Es wurden keine produktiven Kundenwerte gelesen oder geändert, keine Testkonten
in Produktion angelegt und keine E-Mails verschickt. Schreibende Funktionstests
liefen ausschließlich in isolierten Datenbanken mit synthetischen Daten.

Die Prüfrunde ist keine vollständige Freigabe der App. Besonders die tatsächliche
Datenlöschung, Wiederherstellung und Browser-/E-Mail-/Mobilabläufe bleiben offen.

## Bestätigte Befunde und Korrekturen

| ID | Befund vor Korrektur | Umsetzung und Nachtest |
|---|---|---|
| V46-01 | Eine fehlende Löschbestätigung (SQL NULL) konnte als bestätigter Antrag gespeichert werden; ebenso die fehlende Mandatsbestätigung | Ausschließlich ausdrücklich true wird akzeptiert. Falsche, fehlende und ungültige Eingaben führen zu einem Fehler ohne Datensatz. |
| V46-02 | Eine fehlende Verwaltungsentscheidung (NULL) konnte in den Genehmigungszweig fallen | Nur approve oder decline erlaubt; NULL wird vor einer Änderung zurückgewiesen. |
| V46-03 | Ein gesperrter Kunde konnte einen bestehenden offenen Löschantrag zurücknehmen | Rücknahme verlangt einen aktiven Kunden und weiterhin dessen eigenen offenen Antrag. |
| V46-04 | Empfehlungsformular akzeptierte fehlende Einwilligung; Kontaktmethode und E-Mail waren unzureichend geprüft | Explizite Einwilligung, gültige Kontaktmethode und passende Kontaktangabe erforderlich. E-Mail-Format geprüft; Zustellbarkeit wird dadurch nicht bewiesen. |
| V46-05 | Wiederholtes Absenden derselben Empfehlung erzeugte mehrere Datensätze | Gleicher Kontakt über denselben Code innerhalb 24 Stunden liefert denselben Beleg. Unterschiedliche Kontakte bleiben auf fünf pro 24 Stunden begrenzt. Sperre auf dem Empfehlungsgeber serialisiert parallele Aufrufe; echter Parallel-/Lasttest noch offen. |
| V46-06 | Vier Journalfunktionen hatten zusätzliche direkte anon-EXECUTE-Rechte | Rechte explizit entzogen; angemeldete Aufrufe bleiben möglich und rollen-/passwortgeprüft. Es wurde kein anonymer Lesezugriff nachgewiesen: der vorhandene innere Schutz greift. |
| V46-07 | Oberfläche versprach automatische Entfernung und E-Mail; abgeschlossene Archivierung konnte als vollständige Löschung verstanden werden | Nicht belegte Automatik-/E-Mail-Zusage entfernt. Verwaltung unterscheidet jetzt „Zugang deaktiviert“ von vollständiger Datenlöschung. |

Die erste gezielte Testausführung reproduzierte fünf fehlgeschlagene Prüffälle.
Nach Korrektur bestanden alle 16 Lebenszyklusfälle. Anschließend bestanden die
zusätzlichen RPC-Prüfungen und der vollständige Regressionstest.

## Neue Nachweise im bestehenden Abnahmeplan

„Bestanden – isoliert“ bedeutet einen ausgeführten Datenbanktest mit echten
SQL-Funktionen, Tabellenregeln und Rollen, aber ohne echten Browser oder
produktive Geschäftsdaten.

| Plan-IDs | Geprüfte Schritte / Erwartung | Neuer Stand |
|---|---|---|
| LIFE-01 | Einwilligung, eigener Antrag, Doppelantrag, Rücknahme, Fremd-ID, Sperrstatus, erneuter Antrag, Genehmigung/Ablehnung | Bestanden – isoliert |
| LIFE-01 / MAN-03 | 24-Stunden-Frist; nur App lässt Mandat bestehen; kombinierter Antrag widerruft signiertes Mandat mit Auditereignis; zweite Entscheidung gesperrt | Bestanden – isoliert |
| LIFE-02 | Fälligkeit, einmalige Verarbeitung, geschütztes Archiv, Deaktivierung, Fehler-Rollback | Technischer Teil bestanden; vollständige Daten-/Dateilöschung fehlt |
| LIFE-02 | Auth-Konto und Profil nach Verarbeitung prüfen | Nachgewiesen: bleiben bestehen; Profil wird lediglich deaktiviert |
| LIFE-03 | Kunden sehen keine Löscharchive; interne Verarbeitung nicht direkt durch Browserrollen erreichbar | Zugriffsteil bestanden; Aufbewahrungsregeln bleiben offen |
| MAN-02 / MAN-03 | Unvollständige Signatur abweisen; signierte Nachweise unveränderbar; nur Widerruf ohne Belegänderung; fremde Mandate verborgen | Bestanden – isoliert; juristische Signatur-/Vorlagenfreigabe und realer PDF-Ablauf offen |
| REF-01 / REF-02 | Einwilligung, Code, Name, Kontakt, anonymer Schreibpfad ohne Leserecht, Kontakte intern, Wiederholung, Tagesgrenze | Bestanden – isoliert; E-Mail/Browser und Lasttest offen |
| REF-03 | Kunde darf Status nicht selbst bestätigen; Prämie erst bei Mitarbeiterbestätigung; erneute Bestätigung erzeugt keine zweite Prämie | Bestanden – isoliert; Auszahlung und Rücknahmefachregeln offen |
| CHAT-03 / CHAT-04 | Threadlisten, Vorschau und Zähler nach Rollen; interne Meldung nicht in Kundenvorschau; Lesemarkierung; neue Nachricht; Zuordnungsentzug | Bestanden – isoliert; Realtime-/Zweibrowser-Test offen |
| SEC-09 | Beraterkontakt nur aus eigener aktiver Zuordnung; Auth-Status nur für aktive Verwaltung, fehlendes Konto korrekt dargestellt | Bestanden – isoliert |
| SEC-09 | Journal: Kunde/Berater/Anonym abweisen, Zusatzpasswort prüfen, Einträge unveränderbar, manuelle Eingaben validieren | Bestanden – isoliert |
| SEC-09 | Client-Aktivität bestimmt Actor/Kundenbezug selbst; unbekannter Ereignistyp und gesperrter Nutzer abgewiesen | Bestanden – isoliert; sämtliche Download-Unterzweige noch nicht einzeln getestet |
| SEC-12 / OPS-03 | Vier explizite anon-Grants entfernen; Migration zweimal ausführen; authenticated bleibt erhalten | Bestanden – isoliert und produktive Rechte verifiziert |
| OPS-01 | Build und gesamter Testbestand einschließlich PGlite | Bestanden: 153/153 |

## Produktiver Abgleich ohne Kundendaten

- Migration: **20261012094759_validate_lifecycle_consent_v46** erfolgreich angewandt.
- Danach geprüft: explizite NULL-Sperren vorhanden; anonyme Aufrufrechte auf
  die vier Journalfunktionen = 0.
- Elf unveränderte produktive Funktionskörper stimmen per Hashvergleich mit den
  getesteten Quellen überein: Chat-Zugriff/Threads/Zähler/Lesemarkierung,
  Beraterkontakt, Auth-Status, Mandatsschutz sowie vier Journalfunktionen.
- Mandatsschutztrigger ist aktiv. Eigentümer-/Personal-Policies für Mandate,
  Empfehlungen und Löschanträge/-archive entsprechen den getesteten Regeln.
- Direkter Löschprozessor bleibt anon und authenticated verwehrt.
- Keine Views im public-Schema gefunden.
- Die überprüfte cron.job-Liste enthält nur den Fondsjob. Kein automatischer
  Deaktivierungs-/Löschjob ist dort eingerichtet. Auch im App-Quellstand gibt
  es keinen Aufruf des vorhandenen manuellen Verarbeitungs-RPCs.
  Eine außerhalb dieser geprüften Komponenten betriebene Automatik ist nicht belegt.

## Verbleibende Freigabehindernisse

### 1. Tatsächlicher Lösch- und Aufbewahrungsprozess

Der bisherige Verarbeiter kopiert Teile der Daten in ein Archiv und setzt
profiles.is_active auf false. Er entfernt weder Auth-Konto noch Kundentabellen
oder Storage-Dateien. Das Archiv enthält außerdem nur einen Auszug, keinen
vollständigen Datenexport.

Vor produktiver Vollfreigabe sind verbindlich festzulegen und umzusetzen:

1. Welche Datentypen gelöscht, welche aus welchem Grund zeitlich befristet
   aufbewahrt und welche Zugriffe währenddessen gesperrt werden.
2. Technischer Löschumfang je Modul: Auth/Sitzungen, Profil/Stammdaten,
   Verträge/PDF-Dateien, Investments, Nachrichten, Empfehlungen/Kontakte,
   Mandate und Archiv-/Protokollbezüge.
3. Verantwortlichkeit und Ausführung nach Fristende sowie wiederholbare
   Fehlerbehandlung; Status erst nach vollständiger Prüfung als erledigt führen.
4. Behandlung von Backups und wiederhergestellten Daten.
5. Nachweis durch isolierten Komplettlauf und kontrollierte Wiederherstellung.

Es wurde bewusst keine reale Löschung ausgeführt und kein ungeprüfter
Löschjob aktiviert. Eine konkrete Aufbewahrungsfrist wurde nicht erfunden.

### 2. Verbleibende Security-Advisor-Hinweise

- **1 anonym aufrufbare SECURITY-DEFINER-Funktion**: die bewusst öffentliche
  Empfehlungsfunktion. Einwilligung, Leseschutz und Tagesgrenze sind getestet.
  Schutz gegen verteilten Missbrauch und Lastprüfung bleiben offen.
  [Supabase-Einordnung](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- **19 für angemeldete Nutzer aufrufbare SECURITY-DEFINER-Funktionen**:
  diese Zahl ist kein Nachweis einer Lücke. Hauptrollen-/Eigentümerpfade sind
  durch aktuelle und vorhandene Tests abgedeckt, nicht jeder mögliche Unterzweig.
  [Supabase-Einordnung](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- Schutz gegen bekannte kompromittierte Passwörter weiterhin deaktiviert;
  über die verfügbaren Verbindungstools gibt es keinen passenden
  Auth-Konfigurationsschreibzugriff. Aktivierung ist nicht erfolgt.
  [Supabase-Konfiguration](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
- pg_net im public-Schema und drei „RLS ohne Policy“-Hinweise bleiben zur
  gesonderten Bewertung bestehen. Keine pauschale Policy-Öffnung vorgenommen.
  [Erweiterung](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public)
  · [RLS](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)

### 3. Praxis- und Betriebsabnahme

Nächster zusammenhängender Praxislauf nach Bereitstellung der Voraussetzungen:
Einladung → E-Mail → Aktivierung → Anmeldung → Stammdaten → Vertrag/PDF →
Investment/Ziel → Chat → Logout → Passwort-Reset; danach alle Rollen-Gegenproben.

Benötigt: kontrollierte Testpostfächer, ausdrücklich markierte Testkonten,
Browserzugriff, iOS-/Android-Gerätetests. Die vom Sites-Skill vorgeschriebene
control-browser-Funktion fehlt hier weiterhin; laut Skill darf kein
alternativer Browserweg improvisiert werden. Keine dieser Prüfungen wurde
als bestanden verbucht. Wiederherstellung, Leistung, Barrierefreiheit,
tatsächliche PDF-Speicherabläufe und Datenschutzdokumentation bleiben offen.

## Technische Wiederholung und Grenzen

```sh
LOEWENASS_PGLITE_MODULE=/ABSOLUTER/PFAD/node_modules/@electric-sql/pglite/dist/index.js npm run test:acceptance
```

PGlite-Version: 0.5.8; Node gemäß package.json. Der Abnahmerunner bricht ab,
wenn die isolierte Datenbankengine fehlt. Er benötigt keine Produktionsschlüssel.

Neue Dateien:
- tests/helpers/lifecycle-db.mjs
- tests/lifecycle-v46.test.mjs
- tests/rpc-boundaries-v46.test.mjs

Journaltests ersetzen ausschließlich den gespeicherten Passwortdigest durch
einen synthetischen Testdigest. Da PGlite hier kein pgcrypto lädt, bildet eine
Testfunktion dessen SHA256-Aufruf auf PostgreSQLs native SHA256-Funktion ab.
Die Rollenprüfung, Passwortvergleichslogik und Journal-RPCs stammen aus dem
echten Quellstand; der reale Produktionspasswortwert wird weder benötigt noch
ausgegeben. Storage-HTTP, GoTrue-E-Mailversand, echte Sitzungen und PostgREST
werden durch diese Datenbanktests nicht end-to-end geprüft.

Die lokale CLI hatte die Migrationsdatei bereits angelegt, bevor die automatische
Sicherheitsprüfung ihren anschließenden Telemetrieaufruf zu PostHog blockierte.
Dieser Aufruf wurde nicht wiederholt oder umgangen. Die vorhandene Datei wurde
bearbeitet und die Datenbankänderung über den vorgesehenen Supabase-Connector
angewandt; dadurch blieb die weitere Arbeit möglich.

Veröffentlichung des zugehörigen Quellstands wird ausschließlich nach dem
erfolgreichen Sites-Ergebnis gemeldet.

