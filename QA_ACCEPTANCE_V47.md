# V47 – geprüfter Unterlagenversand und Kundenabschluss

Aktualisierung: Versandadapter und Wiederholungsregeln wurden durch V48 ersetzt. Für den aktuellen Hetzner-Stand gilt QA_ACCEPTANCE_V48.md; die folgenden Resend-Einrichtungshinweise beschreiben ausschließlich den historischen V47-Stand.

Stand: 13.10.2026. Aufbau auf dem veröffentlichten Stand V46. Installation verändert keine Kundenakten und verschickt keine E-Mails.

## Umgesetzter Ablauf

1. Ein aktiver Admin oder Backoffice-Mitarbeiter prüft den bestehenden Löschantrag. Nur die ausdrücklich bestätigte kombinierte Auswahl beendet das Maklermandat.
2. „Unterlagen & Abschluss“ liest serverseitig die diesem Kunden zugeordneten Stammdaten, Verträge, Investments samt vorhandenen Beitragsänderungen, Mandate, Nachrichten und Dokumentverweise. Der Assistent hat für diese Implementierung keine echten Kundenakten ausgelesen.
3. Jede Notiz und jedes Dokument muss in der Vorschau berücksichtigt werden. Ausschlüsse sowie redigierte Notiztexte brauchen eine Begründung. Datenänderungen seit der Vorschau bzw. während der Erstellung führen zum Abbruch.
4. Es entsteht eine ZIP mit Daten.txt (vollständiges UTF-8), Daten.json, Datenuebersicht.pdf, Dateiverzeichnis.json und freigegebenen Original-PDFs. Signierte PDFs werden nicht zusammengeführt oder verändert. Fehlende Dateien, Prüfsummenfehler, falsche Kundenzuordnung, mehr als 200 Dokumente oder über 25 MiB führen zum Abbruch. Kein stilles Abschneiden. Größere Fälle benötigen einen betreuten Export. Sonderzeichen, die die eingebettete Schrift nicht besitzt, werden im PDF als Unicode-Code kenntlich gemacht; TXT/JSON bleiben unverändert.
5. Admin/Backoffice lädt das Paket zur Prüfung herunter, bestätigt Inhalt und Empfänger und hinterlegt Aufbewahrungsbegründung sowie nächsten Prüftermin. Dies ist keine automatische rechtliche Bewertung der Begründung.
6. Kunde erhält eine E-Mail mit einem sieben Tage gültigen Link. Berater erhält eine eigene Status-E-Mail ohne Dossier oder Downloadschlüssel. Die Kundenadresse stammt aus bestätigter Auth-Adresse plus übereinstimmendem Profil; die Berateradresse aus aktiver Zuordnung/Staff-Liste. Keine frei eingebbaren Versandempfänger.
7. Download über /unterlagen, unabhängig vom App-Konto: 256-Bit-Link im URL-Fragment, Hash in der Datenbank, zusätzlich Einmalcode an das bestätigte Postfach. Code zehn Minuten gültig, maximal fünf Prüfversuche, eine Anforderung pro Minute und maximal zehn pro Paket. Kein behaupteter unabhängiger zweiter Faktor: Link und Code nutzen dasselbe Postfach.
8. Frühestens 24 Stunden nach Freigabe und nach Annahme beider E-Mails kann Admin/Backoffice den Zugang gezielt deaktivieren. Anschließend erhält der Berater eine weitere Statusmail. Datenlöschung und Aufbewahrungsprüfung bleiben ausdrücklich getrennt; der Vorgang behauptet keine vollständige Löschung.
9. Exportzugriff endet unmittelbar beim Ablauf oder Widerruf. Ein stündlicher, durch eigenes Geheimnis geschützter Supabase-Job entfernt die temporäre ZIP über die Storage-API und bereinigt temporäre Notiztexte, Dateilisten und Empfänger. Entwürfe laufen nach 24 Stunden, freigegebene Pakete nach sieben Tagen ab. Erfolgreiche Bereinigung wird überwacht; ohne frischen Erfolg ist die Freigabe gesperrt. Aufbewahrungsplan und minimales Vorgangsprotokoll bleiben zur gesonderten Prüfung erhalten.

## Sicherheitsgrenzen

- Edge Function `customer-offboarding`: alle Personal-/Adminaktionen mit `auth.getUser` und aktiver Datenbankrolle admin/backoffice. Kein Vertrauen in `user_metadata`. Exportaktionen verlangen zusätzlich SB_REGION=eu-central-1; Browser und Bereinigungsjob fordern Frankfurt explizit an. Andere Ausführungsregionen werden vor Datenzugriff abgewiesen.
- `verify_jwt=false` ausschließlich wegen des separaten Download-/Job-Zugangs. Diese Aktionen prüfen eigene starke Geheimnisse; Personalaktionen bleiben unabhängig authentifiziert.
- Neue Tabellen: RLS aktiv, keine Rechte für anon/authenticated; neue RPCs nur service_role. Neuer Storage-Bucket privat, keine Browser-Storage-Policy. Vorhandene Storage-Policies binden sich an ihre bisherigen konkreten Buckets.
- E-Mail-Annahme wird nicht als Zustellung oder Lesen dargestellt. Versandfehler bleiben sichtbar. Stabile Idempotenzschlüssel, gesperrte parallele Freigabe und maximal 23 Stunden für einen unsicheren Wiederholungsversuch.
- Der alte ungeprüfte Batch-Abschluss wird gesperrt. Keine pauschale irreversible Kundenlöschung.
- Keine Kundendaten oder Schlüssel in Quellcode, öffentlichen Paketen, Protokollausgaben oder URLs im Querystring.

## Noch erforderliche Einrichtung / Abnahme

Der Adapter ist für Resend vorbereitet, aber nicht aktiviert. Ein neuer E-Mail-Auftragsverarbeiter wurde nicht beauftragt. Vor produktiver Aktivierung muss LöwenAss Versanddienst und verifizierte Absenderdomain festlegen sowie dessen Vertrag/Datenschutzbedingungen prüfen; bei bestehendem anderem Versanddienst den Adapter entsprechend anpassen.

Nur im **Supabase Edge-Function-Secrets-Bereich** setzen, niemals im Chat oder Quellcode:
- `OFFBOARDING_RESEND_API_KEY`: auf verifizierte Absenderdomain begrenzter Sendeschlüssel.
- `OFFBOARDING_MAIL_FROM`: verifizierte Absenderadresse mit optionalem Anzeigenamen.
- `OFFBOARDING_MAIL_REPLY_TO`: tatsächlich betreutes Rückantwortpostfach.

Kein API-Key wurde ausgelesen, erfunden oder neu beauftragt. Keine echten Kunden-/Berater-E-Mails wurden gesendet. Klick-/Öffnungstracking beim Versanddienst deaktivieren. SPF/DKIM/DMARC und gegebenenfalls Auslandsverarbeitung/Unterauftragsverarbeiter vor Freigabe prüfen. Link plus E-Mail-Code ist kein unabhängiger zweiter Faktor; für besonders sensible Unterlagen ist die Schutzbedarfsentscheidung des Verantwortlichen erforderlich.

Abnahme mit ausdrücklich benannten Testkonten: beide Postfächer, Spam-/Bounce-Verhalten, Link und Code, erneuter Abruf nach Deaktivierung, Empfängerwechsel, Versandunterbrechung und echte Storage-Bereinigung prüfen. Keine tatsächliche Kundenlöschung für Tests. Unterschiedliche Endgeräte und Tastaturbedienung im Browser noch visuell abnehmen: In dieser Umgebung steht kein zugelassener Browser-Testzugang zur Verfügung.

Die neue Oberfläche verlangt eine Begründung und einen Prüftermin; das ersetzt kein verabschiedetes Lösch-/Aufbewahrungskonzept. Die tatsächliche datensatzweise Löschung nach Ablauf rechtlicher Fristen ist weiterhin ein eigener, noch nicht automatisierter Schritt. Abgelaufene oder widerrufene Pakete vor Abschluss müssen erforderlichenfalls neu vorbereitet werden. Bei unklarem Mailstatus nach 23 Stunden Providerbeleg prüfen; kein unkontrollierter erneuter Versand.

## Prüfungen

- 19 neue isolierte Tests: ZIP/PDF-Inhalte, originale PDF-Bytes, Sonderzeichen, Größen-/Prüfsummengrenzen, Ausschlüsse/Redaktion, Empfängertrennung, Rollen, Quelländerungen, fehlende Konfiguration, Fehlerstatus, Rate Limits, Einmalcodes, Ablauf, Widerruf und Bereinigung.
- Realer PostgreSQL-Code mit synthetischen Datensätzen über PGlite: Rechteentzug, Codeversuche, Wiederverwendung, Ablauf, Abschlussbedingungen, 24-Stunden-Frist, gezielte Deaktivierung und Sperre des alten Batchpfads.
- Generiertes synthetisches PDF mit Poppler gerendert und visuell auf Lesbarkeit geprüft.
- Gesamtabnahme: 170 Tests erfolgreich, keine Fehler, keine übersprungenen Tests. Nach abschließender SQL-Nullwertabsicherung, Schriftkomprimierung und Exportergänzung 19 V47-Tests erfolgreich (15 Handler-/Paketprüfungen, 4 Datenbankprüfungen). Alle sieben HTML-Routenprüfungen einschließlich /unterlagen erfolgreich.
- `tsc --noEmit`: vorhandene Fehler in auth-gate, consultation-notes, customer-data sowie Cloudflare-/Supabase-Typen des bisherigen Workers. Keine neue Diagnose in den V47-UI-Dateien. Kein fehlerfreier Gesamt-Typecheck behauptet.

## Referenzen

- https://supabase.com/docs/guides/functions/secrets
- https://supabase.com/docs/guides/functions/examples/send-emails
- https://supabase.com/docs/guides/functions/schedule-functions
- https://resend.com/docs/dashboard/emails/idempotency-keys
- https://pdf-lib.js.org/
- https://github.com/101arrowz/fflate

Changelog am 13.10.2026 geprüft. Bevorstehende Abschaltung alter TLS-CBC-Verfahren betrifft keine hier genutzten modernen HTTPS-Clients. Es wird keine pauschale DSGVO-Zertifizierung behauptet.

## Installationsnachweis

Beide Migrationen über den verbundenen Supabase-Zugang erfolgreich installiert. Edge Function aktiv. Stündlicher Bereinigungsjob aktiv; erster erfolgreicher Lauf am 13.10.2026 um 07:48:54 UTC. Anonymer Aufruf einer Personalaktion liefert 401 statt Kundendaten. Neue Tabellen und RPCs bleiben direkt für anon/authenticated gesperrt. Der Sicherheitsberater zeigt keine neue öffentliche Berechtigung durch V47; bekannte Bestandswarnungen zu pg_net, geprüften Bestands-RPCs und deaktiviertem Leaked-Password-Schutz bleiben separate Aufgaben.
