# Downloadkorrektur – 15.10.2026

Die produktiven Auditdaten zeigen drei erfolgreiche Paketbereitstellungen, zuletzt 15:31:23 Uhr deutscher Zeit. Paketprüfung und Audit-Schreibvorgang waren damit erfolgreich; ein gespeicherter Browserdownload ist dadurch nicht bewiesen. Die bisherige Browserfunktion klickte einen nicht in das Dokument eingefügten Link nach einem asynchronen Abruf und bot keinen manuellen Link an.

Die Downloadfunktion fügt den Link nun vor dem Klick in das Dokument ein und entfernt ihn verzögert. Die Archivansicht bietet nach Empfang einen sichtbaren nativen ZIP-Downloadlink mit unverändertem Dateinamen. Dessen Blob-URL bleibt während der Ansicht verfügbar und wird beim Kundenwechsel oder Verlassen freigegeben. Der Button zeigt den laufenden Abruf an; ein erneuter Klick nutzt die bereits empfangene Datei. Leere oder nicht binäre Antworten werden zurückgewiesen. Zugriffsschutz, Archivdaten, Mailversand und Löschregeln wurden nicht verändert.

Gezielte Prüfung: verbundener Link beim Klick, unveränderte Dateibytes und Namen, weiter nutzbarer manueller Link nach dem automatischen Klick, URL-Freigabe und Ablehnung leerer/falscher Antworten. Bestehende Archiv-Handler-Prüfungen werden mit ausgeführt. Ein realer Safari-Download auf dem Gerät des Nutzers wurde mangels unterstützter Browser-QA nicht beobachtet.
