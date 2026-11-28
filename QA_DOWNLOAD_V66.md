# Direkter ZIP-Download – 15.10.2026

## Änderung

Der Archivbutton ruft nach aktiver Admin-/Backoffice-Prüfung einen 60 Sekunden gültigen Downloadlink für genau das verifizierte Archivpaket ab. Die Browsernavigation führt direkt zu einer HTTP-Antwort mit Content-Disposition: attachment. Keine Blob-URL, kein simulierter Linkklick, kein Popup, kein zusätzlicher ZIP-Button. Der Bucket bleibt privat. URLs werden auf den bekannten Projektursprung, Archivpfad und ZIP-Downloadparameter eingeschränkt und nicht dauerhaft gespeichert.

Die Prüfsumme wird vor Erteilung des Links verifiziert. Das bestehende Zugriffsprotokoll bleibt erhalten; ein bereitgestellter Download beweist noch keine erfolgreiche externe Ablage. Keine Kundendatenlöschung und kein erneuter Mailversand.

## Gefundener Integrationsfehler

Die verwendete Storage-SDK-Version kodiert den download-Dateinamen erst mit URLSearchParams und anschließend nochmals mit encodeURI. Sonderzeichen werden dadurch doppelt kodiert. Der Dateiname wird jetzt erst nach der Signierung genau einmal über URLSearchParams gesetzt.

## Nachweis vor Veröffentlichung der Oberfläche

- Sieben gezielte Prüfungen bestanden: Downloadnavigation, kurzer Link, Namen mit Umlauten, Signatur-/Pfadbeschränkung, Rollenprüfung, unvollständige/fehlerhafte Antworten und bisheriger Archivzugriff.
- Produktiver Downloadcheck über den geschützten Betriebsendpunkt (pg_net Request 1824): beide vorhandenen ZIP-Pakete tatsächlich per HTTPS vollständig abgerufen. Beide HTTP 200, Content-Disposition attachment, ZIP-Signatur korrekt, SHA-256 stimmt mit dem gespeicherten Paket überein. Rückgabe enthält ausschließlich Prüfstatus, keine Namen, Dokumente oder Downloadtokens.
- Der erste produktive Check (1821) erkannte den oben genannten Kodierungsfehler; erst nach dessen Behebung erfolgte der erfolgreiche erneute Check.
- Die Bedienung in Safari auf dem Gerät des Nutzers wurde nicht direkt beobachtet. Der tatsächliche HTTP-Dateiabruf ist geprüft; dies ersetzt keinen visuellen Browser-End-to-End-Test.
