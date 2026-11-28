# Kundendokumente, Hinweise und freiwilliger Einstieg

Stand: 15.11.2026 · Admin, Backoffice, VP und Kunden-App

## Dokumente gezielt bereitstellen

Öffne **Kunden → Kunde → Kundenakte → Dokumente für die Kunden-App**.
Beim geöffneten Vertrag sind die zugehörigen Dokumente ebenfalls erreichbar.
VP benötigen eine Bearbeitungsberechtigung für die ganze Kundenakte; reine
Leserechte oder die Freigabe eines einzelnen Vorgangs reichen nicht.

1. Datei hineinziehen oder auswählen. Möglich sind PDF, JPG/JPEG, PNG und WebP
   bis 10 MB je Datei.
2. Den passenden **Vertrag** auswählen. Ohne Auswahl wird **Allgemeine Dokumente**
   verwendet. Es wird niemals aus anderen Verträgen eine Zuordnung geraten.
3. Einen **Dokumentnamen** vergeben.
4. **Für Kunden bereitstellen** wählen. Erst der bestätigte Upload und die
   ausdrückliche Veröffentlichung machen die Datei für den Kunden sichtbar.
5. Vorschau kontrollieren. Der Download verwendet den vergebenen Dokumentnamen
   und die korrekte Dateiendung. Die Datei bleibt eigenständig im CRM gespeichert.

Im Kundenkonto gilt: **Vermögen → Meine Verträge → Vertrag öffnen → Dokumente**.
Unterhalb der Vertragsübersicht liegen die **Allgemeinen Dokumente**. Der zuvor
angelegte zusätzliche Menüpunkt „Meine Dokumente“ entfällt.

## Allgemeine Dokumente selbst zuordnen

Der Kunde kann ein freigegebenes allgemeines Dokument über **Einem eigenen
Vertrag zuordnen** einem seiner eigenen Verträge zuweisen. Nach **Zuordnen**
liegt es dort und erscheint nicht mehr in Allgemeine Dokumente. Ein fremder
Vertrag ist ausgeschlossen. Der Kunde kann dadurch weder interne Dateien
freigeben noch die Veröffentlichung zurücknehmen. Eine bereits einem Vertrag
zugeordnete Datei wird durch diese Kundenfunktion nicht erneut umgehängt.
Korrekturen daran übernimmt ein berechtigter VP, Admin oder Backoffice.

Bereits gespeicherte Dateien bleiben erhalten. Für die bisher ohne Vertrag
bereitgestellte Datei wird keine automatische Zuordnung vorgenommen.

## Bereitstellung und Angaben ändern

Mit dem Stiftsymbol lassen sich Dokumentname und Zuordnung bearbeiten. Eine
veröffentlichte Datei vor einer Änderung der Vertragszuordnung zunächst über
**In Kunden-App** zurücknehmen. Anschließend die Zuordnung speichern und bei
Bedarf erneut bereitstellen. Der Kunde kann eine allgemeine Datei ausdrücklich
selbst zuordnen; hierbei bleibt die bestehende Freigabe erhalten.

Wird der Haken **In Kunden-App** entfernt, werden neue Kundenabrufe gesperrt.
Die CRM-Datei bleibt erhalten. Bereits heruntergeladene Kopien beim Kunden werden
nicht gelöscht. Für geänderte Dateiinhalte eine neue Datei bereitstellen;
vorhandene Originaldateien werden nicht still überschrieben.

## Neue Dokumente und Handy-Push

Nach Bereitstellung erscheint ein Hinweis an der Glocke im Kundenkonto. Bei einem
betroffenen Vertrag zeigt die Übersicht die Anzahl neuer Dokumente. Die Glocke
führt zum richtigen Vertrag beziehungsweise zu Allgemeine Dokumente. Nach einem
bestätigten Abruf per Vorschau oder Download gilt das Dokument als gesehen.
Das bloße Öffnen der Vertragsübersicht bestätigt noch keine Kenntnisnahme.

Unter der Glocke kann der Kunde **Handy-Push aktivieren**. Die Browser-/
Betriebssystemberechtigung wird erst nach diesem Klick angefragt. Auf iPhone und
iPad die App zuerst zum Home-Bildschirm hinzufügen und darüber öffnen. Unter
https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ ist die
Plattformvoraussetzung beschrieben. Die Funktion hängt von Browser, Gerät,
Systemeinstellungen und einer gültigen Registrierung beim Push-Dienst ab.

Die Push-Meldung lautet allgemein: **Ein neues Dokument steht in deiner App
bereit.** Vertragsnummer, Name und Dokumentinhalt werden nicht mitgeschickt.
Antippen öffnet die App bei den Verträgen. Anmeldung und Kundenberechtigung
bleiben erforderlich. Der Versand erfolgt über die Standard-Push-Dienste des
Browsers ohne zusätzlich eingebundenen kostenpflichtigen Push-Anbieter.

Ein angenommener Push-Auftrag ist kein Nachweis, dass der Kunde die Meldung
empfangen oder gelesen hat. Versandfehler lassen die Dokumentbereitstellung und
den Hinweis in der App bestehen. Berechtigte VP können an noch offenen
Versandaufträgen **Handy-Push erneut versuchen** wählen. Je Auftrag werden
höchstens drei Versuche ausgeführt. Abgelaufene Geräte werden ausgetragen.
Erfolgreiche oder aktuell laufende Aufträge werden nicht doppelt versendet.

Der Kunde kann Handy-Push auf diesem Gerät deaktivieren. Beim regulären Abmelden
wird die lokale Push-Registrierung ebenfalls beendet. Andere Geräte bleiben
unverändert. Die Benachrichtigungsfunktion muss auf den tatsächlich verwendeten
Endgeräten abgenommen werden; der automatisierte Test ersetzt keinen Gerätetest.

## Anmeldung und freiwilliger Einstieg

Die gemeinsame Basis ist **https://loewenass.pillig-koeln.de**.

| Zugang | Adresse | Verwendung |
| --- | --- | --- |
| Kunden anmelden | https://loewenass.pillig-koeln.de/app/login | Bestehendes Kundenkonto verwenden |
| Kunden registrieren | https://loewenass.pillig-koeln.de/app/registrierung | Neues Kundenkonto anlegen und E-Mail bestätigen |
| CRM anmelden | https://loewenass.pillig-koeln.de/crm/partner | Admin, Backoffice und freigegebene VP |
| Partner aktivieren | https://loewenass.pillig-koeln.de/crm/partner/registrierung | Persönlichen Einladungslink öffnen und eigenes Passwort festlegen |

Partnerkonten werden im bestehenden Onboarding beim Kick-off durch berechtigte
Personen angelegt. Der allgemeine Partner-Aktivierungslink ist keine offene
Selbstregistrierung: Erst eine gültige persönliche Einladung und ein aktives
Mitarbeiterprofil ermöglichen die Aktivierung. Der Pfad vergibt keine Rollen.
Neue Kunden verwenden ausschließlich die Kundenregistrierung.

DNS und HTTPS der Basis sind eingerichtet. Supabase verwendet die neue Basis
als Site URL; die vier genauen Bestätigungs-/Aktivierungs-/Wiederherstellungspfade
sind zusätzlich erlaubt. Die bisherigen drei Rücksprünge bleiben für bestehende
E-Mails erhalten. Bestätigung und normale Passwort-Wiederherstellung verwenden die neue Basis.
Neue automatisch versandte Partner-Einladungen verwenden jetzt den persönlichen
Aktivierungslink unter `/crm/partner/registrierung`. Der Einladungsdienst wurde
nach ausdrücklicher Freigabe aktualisiert. Die Kontorolle wird im bestehenden
berechtigten Kontoanlageprozess festgelegt; sie entsteht nicht durch den Link. Bereits versandte E-Mails behalten ihre
ursprünglichen Links; Übergabe-/Archiv-E-Mails des bisherigen Abschlussdienstes
verwenden ebenfalls weiterhin den bisherigen Zugang.

Nach Bestätigung der Kunden-E-Mail führt **App einrichten** zum persönlichen
Einstieg. Empfehlungslinks verwenden die tatsächlich geöffnete App-Adresse.
Die vorhandenen Konten und Daten werden gemeinsam weiterverwendet. Beim ersten
Wechsel zur neuen Adresse erneut anmelden. App-Installation und freiwilliger
Handy-Push gehören zur jeweiligen Adresse und müssen bei Bedarf neu eingerichtet
werden. Es wurde keine weitere Domain und kein Hostingpaket bestellt.

Drei freiwillige Schritte stehen bereit:

1. **Ziele & Wünsche:** Ziele auswählen; die vorhandenen Bilder für Ruhestand,
   Traumauto, Eigenheim und Weltreise können auf der Startseite erscheinen.
2. **Persönliche Angaben:** die gewünschten Kontaktdaten und Anschrift ergänzen.
3. **Vorhandene Verträge:** Anbieter, Produkt, Bereich und bei Bedarf Nummer
   erfassen. Die vom Kunden eingegebenen Angaben sind keine fachliche Bestätigung
   des Versicherungsschutzes oder der Vertragsdaten durch einen VP.

Jeder Schritt hat **Diesen Schritt überspringen**. **Für jetzt überspringen · App
öffnen** beendet den Einstieg für jetzt. Bereits gespeicherte Angaben bleiben
bestehen; neue ungespeicherte Eingaben werden beim Überspringen nicht übernommen.
Die App bleibt zugänglich, auch wenn der Einrichtungsstand vorübergehend nicht
bestätigt werden kann. Im Profil führt **App einrichten** später wieder zurück.
Die notwendigen Zugangsdaten und Datenschutzbestätigung für das Kundenkonto
gehören zur Registrierung; sie sind keine freiwilligen Profil-Schritte.

Die vier Hauptpunkte Start, Budget, Vermögen und Service bleiben erhalten. Es
kommt kein zusätzlicher Rechner hinzu. Bestehende Budgetfreigaben, Fonds,
Rendite-/Kosten-/Steuerannahmen und vorhandene Kundendaten werden weiterverwendet.

## Nachweise und Ablage

Geschäftliche Änderungen an Dateiangaben, Vertragszuordnung, Bereitstellung und
freiwilligem Einrichtungsstand werden datenbankseitig mit handelnder Person,
Zeitpunkt, Kundenbezug und geänderten Feldnamen erfasst. Dateiinhalte und Push-
Endpunkte werden nicht ins Betriebstagebuch kopiert. Technische Zustellversuche
sind getrennte, geschützte Betriebsdaten. Die bisherigen Export-, Archiv- und Löschabläufe berücksichtigen die
gespeicherten Kundenangaben und Originaldateien. Der zusätzliche optionale
Einrichtungsstand ist separat geschützt; sein zusätzlicher Einbau in das
Übergabepaket wurde in dieser Veröffentlichung zurückgestellt.
