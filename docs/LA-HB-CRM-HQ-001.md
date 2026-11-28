# Head Quarter – Bereiche und Inventar selbst gestalten

Löwen Assurance · Bedienstand V98 · 10.11.2026

## Einstieg

Admin und Backoffice öffnen **Head Quarter** in der Navigation. Zunächst gibt es keine vorausgesetzten Inventarbestände. **Startstruktur übernehmen** erzeugt auf Wunsch Bereiche für Materialraum/Lager, IT, Büroausstattung, Organisation sowie einen Link zur vorhandenen Schlüsselverwaltung. Die Struktur ist ein Vorschlag und kein Import der nicht auslesbaren MindMeister-Karte.

## Bereiche und Unterpunkte

- **Bereich anlegen** erstellt einen Unterpunkt des ausgewählten Bereichs. Für einen neuen Hauptbereich zuerst Head Quarter wählen.
- Unter **Bereich bearbeiten** Name, Beschreibung, optionalen Link und übergeordneten Bereich ändern. Bereiche lassen sich auch durch Ziehen auf den gewünschten Elternbereich verschieben. Als Alternative steht die Auswahl im Bearbeitungsformular bereit.
- Mit **Eine Position nach oben / unten** die Reihenfolge innerhalb einer Ebene ändern. Ein Bereich kann nicht in sich selbst oder einen eigenen Unterpunkt verschoben werden.
- **Bereichsbaum** und **Mindmap** zeigen dieselbe gespeicherte Struktur. In der Mindmap Bereiche anklicken und Unterpunkte über +/− ein- beziehungsweise ausklappen. Die Ansicht lässt sich vergrößern und verkleinern.
- **Bereich auflösen** entfernt den gewählten Bereich. Seine Unterpunkte und Inventareinträge einschließlich archivierter Einträge werden in den gewählten Zielbereich verschoben. Gleichnamige Bereiche auf derselben Zielebene gegebenenfalls vorher umbenennen.

## Inventar erfassen

**Inventar erfassen** öffnet die Eingabe. Name, Menge, Einheit und Status sind die Grundangaben. Einheit und Status lassen sich frei eingeben; vorhandene Vorschläge müssen nicht verwendet werden. Ein Eintrag kann auch zunächst ohne Bereich angelegt werden.

Unter **Weitere Angaben** stehen Inventarnummer, verantwortliche Person, Standort, Hersteller, Modell, Seriennummer, Anschaffungsdatum und -wert, Mindestbestand, nächster Prüf-/Wartungstermin sowie ein Link zu Unterlagen bereit. Die Inventarnummer ist optional und darf, wenn verwendet, nur einmal vorkommen. Der Anschaffungswert gilt je Einheit.

**Eigene Felder** ergänzt beliebige benannte Textangaben, beispielsweise RAM, Betriebssystem, Lizenzende, Regalplatz oder Wartungshinweise. Feldnamen und Werte können nachträglich geändert oder entfernt werden. Notizen halten zusätzliche Informationen fest.

## Schlüssel und Transponder im gemeinsamen Bestand

Unter **Inventar erfassen → Eintragsart** zwischen sonstigem Inventar, Schlüssel und Transponder wählen. Jede physische Nummer einzeln mit Menge 1 erfassen; führende Nullen bleiben erhalten. Die Nummer erscheint sofort auch unter **Team → Schlüsselverwaltung** und steht dort sowie im Onboarding zur Ausgabe bereit. Umgekehrt erscheinen dort angelegte Nummern automatisch im Inventar: im verlinkten Schlüsselbereich, sofern vorhanden, sonst unter **Nicht zugeordnet**. Ein gewöhnlicher Inventareintrag lässt sich durch Auswahl der Eintragsart nachträglich verbinden. Bereits vorhandene Nummern über ihren bestehenden Eintrag bearbeiten.

Nummer und Bezeichnung gelten gemeinsam. **Bestandsstatus** und **Zugang / Bereich** beziehen sich auf das Zugangsmittel; **Standort / Lagerplatz** bleibt eine eigene Inventarangabe. Bei Ausgabe aktualisieren sich Status **Ausgegeben** und Empfänger automatisch; die Nummer ist für weitere Ausgaben gesperrt. Eine Rückgabe entfernt den aktuellen Empfänger und gibt eine einsatzbereite Nummer wieder frei. Verlorene, gesperrte und ausgemusterte Nummern bleiben gesperrt. Die tatsächliche Sperrung im Zutrittssystem erfolgt separat.

Über **Ausgabe / Verlauf** zur betreffenden Nummer in der Schlüsselverwaltung wechseln. **Im Inventar öffnen** führt zurück. Nach einem Tabwechsel werden die Übersichten aktualisiert; mit **Aktualisieren** kann der aktuelle Stand auch direkt geladen werden. Ein alter Bearbeitungsstand überschreibt keine zwischenzeitliche Ausgabe. Nach der ersten Ausgabe bleiben Nummer und Art unverändert. Kategorien können weiterhin frei gewählt und verschoben werden.

Ein ausgegebener Schlüssel lässt sich erst nach seiner tatsächlichen Rückgabe archivieren. Archivierte Nummern erscheinen nicht in der Ausgabeauswahl; Wiederherstellen hebt nur die Archivierung auf. Ein weiterhin gesperrtes oder ausgemustertes Zugangsmittel wird dadurch nicht einsatzbereit. Verlauf und Onboardingbelege bleiben erhalten. Der CSV-Export enthält den aktuellen Status und Empfänger.

## Bestand finden, exportieren und aufbewahren

Die Suche berücksichtigt auch Inventarnummern, Seriennummern und eigene Felder. Bei einem ausgewählten Bereich lassen sich Unterpunkte in die Auswahl einbeziehen. Mindestbestandsunterschreitungen und fällige Prüftermine werden in der Auswahl hervorgehoben.

**CSV exportieren** lädt die gesamte gefilterte Auswahl mit ihren Bereichspfaden und Zusatzangaben herunter. Der Export umfasst nicht nur die sichtbare Seite. Sehr große Auswahlen über 10.000 Einträge müssen eingegrenzt werden.

**Archivieren** bewahrt einen Eintrag auf. Über den Archivfilter kann er eingesehen und mit **Wiederherstellen** zurückgeholt werden. Das Auflösen eines Bereichs löscht keine Inventareinträge.

Links besitzen eine Vorschau und können in einem neuen Tab geöffnet werden. Eine externe Seite kann die Einbettung blockieren; dann den neuen Tab verwenden.

## Rechte und Nachvollziehbarkeit

Head Quarter ist für Admin und Backoffice verfügbar. Vertriebspartner und Kunden erhalten keinen Zugriff auf den allgemeinen Bestand. Die eigenen Schlüsselausgaben bleiben für Vertriebspartner im separaten Bereich **Team → Schlüsselverwaltung** sichtbar.

Änderungen an Bereichen und Inventar werden automatisch im geschützten Betriebstagebuch erfasst. Das Journal hält handelnde Person, Zeitpunkt und geänderte Feldnamen fest. Inhalte eigener Felder, Notizen oder Seriennummern werden dort nicht erneut als Werte abgelegt. Softwareaktualisierungen erzeugen keine Journaleinträge.
