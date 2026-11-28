# V67 – Ablage bestätigen und produktive Kundenakte löschen

## Umfang

Ein neuer ausdrücklicher Auftrag durch einen aktiven Admin oder Backoffice-Mitarbeiter verbindet die externe Ablagebestätigung mit der Löschung. Ein zuvor gespeicherter V62-Vermerk löst keine Löschung aus. Download bereitstellen → ZIP extern sichern/Lesbarkeit bestätigen → Ablageort → „3. Ablage bestätigen und Kunden löschen“. Der Browser kann den Abschluss eines Dateidownloads nicht beweisen; die verantwortliche Person bestätigt ihn ausdrücklich. Server prüft Downloadbereitstellung durch dasselbe Konto nach Paketerstellung.

Entfernt werden Verträge, Investments samt Beitragsdaten, zusätzliche Stammdaten, Notizen, Chat, Empfehlungsdaten des Kunden, operative Archivkopie, Originaldateien und Backoffice-ZIP. Ein Hashvergleich von Daten und Originaldateien verhindert die Löschung bei einer veralteten Übergabe. Nicht exportierte Storage-Dateien blockieren den Vorgang. Schreibsperren schützen die bestätigte Akte; Storage-Löschungen erfolgen über die Storage-API, nicht per SQL. Abschluss erst nach bestätigter Abwesenheit der Dateien und erfolgreicher Datenbanktransaktion. Teilfehler bleiben offen und können im vorhandenen 15-Minuten-Job fortgesetzt werden.

Erhalten bleiben inaktive Identität/Kundeneintrag, Löschdokumentation, Betriebstagebuch und unveränderbare Mandatsnachweise einschließlich ihrer Nachweisdaten. Keine Änderung ihrer Schutzregeln oder Fremdschlüssel. Kundenausfertigung im separaten Download-Bucket bleibt bis zur bereits zugesagten Frist; bestehende Bereinigung danach bleibt bestehen. Keine vollständige Jahreslöschung des Kundeneintrags oder Nachweisbestands neu aktiviert. Externe Ablage und Sicherungen werden nicht gelöscht. Die Oberfläche benennt den verbleibenden Umfang ausdrücklich.

## Prüfung am 15.10.2026

- 18 automatisierte Tests erfolgreich: neue Löschlogik, tatsächliche PostgreSQL-Migration via PGlite, Download, Archiv, Wiedervorlage.
- PostgreSQL-Test mit Verträgen, Investments/Beiträgen, unterschriebenem Mandatsnachweis, fremder Akte: richtige Akte entfernt, fremde Akte und Nachweise unverändert. Anonyme/Kunden/Berater können den Auftrag nicht erteilen. Download, Bestätigung, Versionsprüfung und Löschsperre geprüft.
- Geänderte Daten/Dateien, defektes ZIP, nicht exportierte Dateien: keine physische Löschung. Fehlgeschlagenes oder wirkungsloses Storage-Remove: kein falscher Erfolg; Wiederaufnahme getestet.
- `scripts/verify-archive-v67.sql` auf dem bestehenden Projekt erfolgreich, ausschließlich synthetische Daten und ROLLBACK. Keine echten Akten gelöscht und keine E-Mails gesendet.
- Vinext-Produktionsbuild erfolgreich. Keine neuen V67-Befunde im Supabase-Sicherheitsberater; vorhandene Befunde außerhalb dieses Umfangs unverändert.
- Migration erfolgreich angewendet. Edge `customer-offboarding` Version 15 ACTIVE.
- Live-HTTP-Prüfung des neuen Endpunkts: ohne Anmeldung korrekt HTTP 401 `authentication_required`; keine Kundendaten angefasst.
- Kein Browser-/Endgerätetest verfügbar; insbesondere tatsächlicher Browserdownload plus anschließender Klick durch eine Person bleibt als Praxistest offen.

## Praxistest

1. Admin/Backoffice → Gelöschte Kunden → ausschließlich dafür vorgesehenen Testkunden öffnen.
2. Vollständigen Ordner herunterladen, ZIP entpacken, Lesbarkeit prüfen und extern sicher ablegen.
3. Ablageort eintragen und Sicherung bestätigen. „Ablage bestätigen und Kunden löschen“ anklicken.
4. Erfolg muss „Kundenakte gelöscht“ und Löschdatum anzeigen; keine Akten-/Dokumentdownloads mehr verfügbar. Kundeneintrag und Nachweise bleiben erhalten. Betriebstagebuch enthält Auftrag und Abschluss mit Verantwortlichem.
5. Bei Fehler muss der Vorgang offen bleiben; keine Erfolgsbestätigung allein durch Absenden.
