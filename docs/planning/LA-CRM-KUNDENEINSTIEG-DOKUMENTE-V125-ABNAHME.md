# Kundeneinstieg und vertragsbezogene Dokumente

Stand 15.11.2026. Konkretisierung von P01-D06; die übrigen QM-Pakete und die
fachliche Abschlusskontrolle bleiben offen.

## Fertiger Funktionsumfang

- Dokument beim zugehörigen Vertrag; ohne Zuordnung Allgemeine Dokumente
  innerhalb von Meine Verträge. Kein zusätzlicher Menüpunkt Meine Dokumente.
- Kunde kann eine eigene veröffentlichte allgemeine Datei einem eigenen Vertrag
  zuordnen. Vertrauliche interne oder fremde Unterlagen bleiben geschützt.
- In-App-Glocke und neue-Dokumente-Hinweise am Vertrag; gesehen erst nach Abruf.
- Freiwilliger Handy-Push über standardisierte Browserdienste; kein vertraulicher
  Inhalt im Push. Browser-/Gerätefreigabe erforderlich, iPhone als Home-App.
- Geschützte Gerätezuordnung, VAPID, serverseitiger Versand mit eigenem Worker-
  Geheimnis, begrenzte Wiederholungen und Ablaufbehandlung. Geheimnisse liegen
  ausschließlich in den geschützten Laufzeitvariablen; kein Schlüssel im Repo.
- Neuer Kundeneinstieg über https://pillig-koeln.de/registrieren nach bestätigter
  E-Mail mit freiwilligen Schritten Ziele/Bilder, Angaben und vorhandene Verträge.
  Jeder Schritt und der gesamte Einstieg sind überspringbar und später erreichbar.
- Vorhandene Zielbilder, vier Hauptpunkte der Navigation, Budgetfreigaben,
  Investmentrechner, Fonds und Kosten-/Steuermodelle bleiben erhalten.
- Vorhandene Dateien bleiben gespeichert; unzugeordnete Veröffentlichung bleibt
  allgemein erreichbar. Keine erfundenen Vertragszuordnungen oder Videofunktionen.

## Prüfung

35 gezielte Prüfungen bestanden, einschließlich bestehender Rollen-, Dokument-,
Budget-/Rechner-, Archiv-, Lösch- und Journalgrenzen. Danach 14 abschließende
Prüfungen bestanden, einschließlich erneut geprüfter neuer Abläufe und sieben
öffentlicher HTML-Einstiege. TypeScript und Produktionsbuild erfolgreich.

PGlite-Prüfungen nutzen tatsächliche Datenbankrollen und RLS. Push-Signaturen,
Providerbindung, leere vertraulichkeitswahrende Push-Nutzlast, Zustellfehler,
Duplikatschutz sowie Service-Worker-Klickziel sind automatisiert geprüft.
Eine erfolgreiche Push-Annahme ist keine Zustell- oder Lesebestätigung.

Kein echter neuer Kundenaccount und keine Test-Push-Nachricht an einen Kunden
wurden im Produktivbestand angelegt oder versendet. Vollständiger Browser-/
Geräte- und E-Mail-Ende-zu-Ende-Test bleibt offen. Registrierung und
Bestätigungsseiten wurden aus dem gebauten Worker als HTML geprüft.

## Live-Aktivierung

Native Migration `20261115095809_contract_documents_and_optional_customer_start_v125`
erfolgreich angewendet. Tabellen und Funktionen gegen anonyme bzw. direkte
Clientzugriffe geprüft. Bestehende Dokumentdatei erhalten. Ein allgemeiner
In-App-Hinweis für das bestehende veröffentlichte Dokument vorhanden, kein
nachträglicher Handy-Push erzeugt. Neuer Einrichtungsstand hat keine Testzeilen.
Geschäftliche Zuordnungen und Einrichtung sind journalisiert; technische Push-
Token und Zustellaufträge werden nicht ins Betriebstagebuch kopiert.

Runtime-Konfiguration für Push in Sites als Geheimnisse hinterlegt. Datenbank
enthält nur den Prüfhash des Worker-Geheimnisses. Der geplante zusätzliche
Einbau des freiwilligen Einrichtungsstands in das Edge-Übergabepaket wurde von
der automatischen Sicherheitsprüfung abgelehnt: Der Austausch der umfangreichen
produktiven Abschluss-/Löschfunktion wurde als zu weitreichend bewertet. Die
einzelne zusätzliche Quellzeile wurde zurückgenommen. Keine Umgehung, kein
zweiter Veröffentlichungsversuch dieser Funktion. Die bestehende Edge Function
Version 20 bleibt erhalten und berücksichtigt die bereits vorhandenen
Kundenangaben, Verträge und unveränderten Dateien. Der zusätzliche Export des
Einrichtungsstands bleibt offen. Die beantragten App-Funktionen sind davon
unabhängig. Website-Version 125 wurde erfolgreich veröffentlicht (Runtime-Revision 2).

Im abschließenden Übergangscheck wurden verbrauchte Benachrichtigungslinks
gegen wiederholtes Öffnen bei Statusabfragen abgesichert. Nach abgelaufenem
Versand-Lease ist ein unterbrochener Push-Auftrag wieder gezielt wiederholbar.
Sieben dazu passende Prüfungen, TypeScript und erneuter Produktionsbuild
bestanden. Native Ergänzung `20261115100902_document_push_retry_after_disconnect_v125`
angewendet. Abschlussfassung als Site-Version 126 erfolgreich veröffentlicht; Quelle
`acb20749b6794c7e2d29948afa2716426215ad17`, Runtime-Revision 2.
Registrierungslink: https://pillig-koeln.de/registrieren .
