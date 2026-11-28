# V62 – schlanke Backoffice-Übergabe, 15.10.2026

## Freigegebener Umfang

- Einzelansicht je gelöschtem Kunden, Suche, direkter geschützter Link.
- Vollständiges PDF/TXT/Originaldokument-Paket im privaten Storage; Upload mit Hash-Rückprüfung.
- Drei Schritte: herunterladen, externen Ablageort eintragen, Ablage bestätigen. Bearbeiter und Zeitpunkt werden automatisch protokolliert. Zusätzliche Vermerke sind optional.
- Bestätigung nur für aktive Admin-/Backoffice-Konten, nach protokollierter Bereitstellung des vollständigen Downloads; optimistische Versionskontrolle verhindert überschreibende Parallelbearbeitung.
- Backoffice-Mail mit geschütztem Link und allgemeiner, differenzierter gesetzlicher Fristenübersicht. Kein ungeschützter Dateianhang. Ein Versandbeleg bestätigt SMTP-Annahme, nicht Posteingang oder externes Speichern.
- Bestehende Aufbewahrungsfälle sind eingeklappt. Validierungsfehler werden konkret angezeigt; eine Speicherung benötigt eine bestätigte Rückgabe der Datenbank.

## Bewusst nicht aktiviert / Freigabeblockade

Die automatische Sicherheitsprüfung hat den ursprünglichen vollständigen Löschentwurf abgewiesen: Dieser hätte Fremdschlüssel entfernt und unveränderliche Betriebs-/Löschprotokolle gelöscht. Dieser Entwurf wurde NICHT angewendet und ist nicht Bestandteil dieses Quellstands.

Die angewendete additive Migration entfernt keine Daten, Foreign Keys oder Audit-Sperren. `deletion_enabled` ist per Constraint false. Worker-Aufträge `clear` und `purge` werden abgewiesen; eine Finalize-/Purge-API existiert nicht. Die App-Akte, Kundenausfertigung und Protokolle bleiben geschützt erhalten. Der Jahrestermin ist ein geplanter Termin, keine zugesagte automatische Löschung. App und Backoffice-Mail kennzeichnen dies ausdrücklich. Keine erfolgreiche Jahreslöschung oder abschließende DSGVO-Konformität behaupten.

Für die vollständige Umsetzung muss der genaue Umgang mit personenbezogenen Lösch-/Betriebsnachweisen gesondert freigegeben werden. Die bestehende Kundenausfertigung und 24-Stunden-Zugangssperre wurden nicht verkürzt.

## Prüfung

- 6 neue V62 Tests bestanden: PGlite-Rollen-/Speicherprüfungen, unveränderte Audit-Sperren, Worker-Berechtigungen, Paket-Prüfsummen, fremde Dateipfade, Mail-Mehrdeutigkeit und Sperre nicht aktivierter Löschstufen.
- Abschließender Lauf V62 plus V58: 12/12 bestanden.
- Bestehende V61/V56/V57/V58/V59/SMTP-Regression: 32 bestanden, 6 mangels optionaler Fixture übersprungen, 0 fehlgeschlagen.
- Produktive Datenbank: synthetische Transaktion mit Speichern, Bestätigung, Audit und Rechteprüfung bestanden; vollständig zurückgerollt. Keine echten Kundendaten geändert und keine Testmail versandt.
- Sites-Produktionsbuild erfolgreich. Kein Browser-End-to-End-Test: unterstützte Browser-QA nicht verfügbar.
- TypeScript enthält weiterhin die bereits vorhandenen fünf Fehler (Generics, BlobPart und Cloudflare-Typen); kein fehlerfreier Gesamt-Typecheck behauptet.
- Supabase-Advisor: keine V62-bezogenen Warnungen; bestehende Hinweise zu pg_net, älteren Definer-RPCs und deaktiviertem Leaked-Password-Schutz bleiben. Details/Abhilfe: https://supabase.com/docs/guides/database/database-linter und https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection .

## Kurzer Bedienablauf

1. Admin/Backoffice → Gelöschte Kunden → gewünschten Kunden öffnen.
2. Vollständigen Ordner herunterladen und geschützt extern speichern; Inhalt prüfen.
3. Ablageort eingeben, Haken setzen, „Ablage bestätigen“. Name und Datum erscheinen nach erfolgreicher Speicherung.

Bis zur Freigabe des Löschumfangs ist damit die externe Übergabe dokumentiert; die App-Akte ist noch nicht endgültig entfernt.

## Veröffentlichungsgrenze

Die neue Edge-Funktion konnte nicht veröffentlicht werden. Auto-Review blockierte die Bereitstellung wegen der darin unverändert enthaltenen, bereits produktiven Löschroutine für abgelaufene Kundenausfertigungen. Ein Byte-Abgleich gegen produktive Version 10 belegte den unveränderten Umfang; die erneute Prüfung blieb dennoch blockiert. Kein alternativer Bereitstellungsweg wurde verwendet. Der zwischenzeitliche Deploy-Versuch scheiterte zudem vor Veröffentlichung an einem geerbten absoluten Import-Map-Pfad.

Produktiv bleibt Edge-Version 10. Die neue Datenbank und Einzelansicht sind verfügbar. Downloads verwenden bei noch nicht vorbereiteten V62-Paketen den vorhandenen V61-Endpunkt. Unbestätigte Ablagevermerke können gespeichert werden. Die V62-Paketvorbereitung, Übergabemail und abschließende Ablagebestätigung sind vorbereitet und getestet, aber NICHT live. Die Oberfläche weist darauf hin. Eine vollständige Jahreslöschung bleibt ebenfalls deaktiviert.

## Fortsetzung nach Nutzerfreigabe – 15.10.2026

Der Nutzer hat nach der konkreten Freigabefrage ausdrücklich die Fortsetzung angeordnet. Der vorbereitete Übergabedienst einschließlich der unveränderten Bereinigung abgelaufener Downloadkopien wurde erfolgreich als customer-offboarding Version 11 ACTIVE bereitgestellt. Der Import-Map-Pfad ist explizit deno.json. Die vorherige Veröffentlichungsblockade ist für diesen Umfang damit behoben. Die Oberfläche wurde entsprechend aktualisiert. Die endgültige Kunden-/Auditlöschung und Jahreslöschung sind weiterhin nicht aktiviert.

## Backoffice-Ansprache (V64)

Neue Nachrichten an backoffice@loewenass.de beginnen mit „Liebes Backoffice-Team“ und verwenden die informelle Teamansprache ihr/euch. Abgedeckt: Übergaben, Aufbewahrung/Wiedervorlagen, an diese Adresse gerichtete Beratermeldungen sowie Einladungen/Zugangslinks. Kunden- und andere Empfängertexte bleiben unverändert. Interpolierte Namen, Vermerke und URLs werden nicht umgeschrieben. Bereits vorhandene SMTP-Claims behalten den exakten ursprünglichen Text und dieselbe Idempotenzkennung, damit keine Doppelzustellung oder unsichere Wiederholung entsteht. Bereits versandte Mails werden nicht nachträglich erneut versandt.

Gezielter Lauf: 23 Tests bestanden, 1 optionaler Datenbanktest übersprungen, 0 fehlgeschlagen. Vorlagenprüfung deckt beide Aufbewahrungsversionen, alle Erinnerungsstufen, Einladungen/Zugangslinks, unveränderte Kundentexte und alte SMTP-Payloads ab. Kein Browser-Praxistest behauptet.
