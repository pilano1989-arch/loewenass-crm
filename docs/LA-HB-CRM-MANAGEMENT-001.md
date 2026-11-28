# CRM-Arbeitstag, Pflichtaufgaben und Qualitätssicherung

Löwen Assurance · Bedienstand V110 · 12.11.2026

## Tatsächliche Fristen und interne Wiedervorlagen

Ergänzung vom 19.11.2026: In einem Kundenvorgang oder Schadenfall **Tatsächliche Frist** öffnen. Die nächste maßgebliche Frist mit Datum und Uhrzeit aus der Originalunterlage sowie **Quelle / Fundstelle** erfassen. Beispielsweise Gesellschaftsschreiben, Dateiname oder Asana-Vorgang angeben. Die **interne Wiedervorlage** bleibt ein eigener Bearbeitungstermin; ihre Änderung verschiebt die tatsächliche Frist nicht. Gleichzeitig laufende unabhängige Vorgänge werden getrennt geführt. Ein früherer Friststand bleibt beim späteren Ersetzen im Änderungsverlauf erhalten.

Die persönliche Vorwarnung im Arbeitskorb beginnt für den VP fünf Arbeitstage vorher. Zwei Arbeitstage vorher erscheint zusätzlich bei Backoffice und Geschäftsführung unter **Eigene Aufgaben** ein Hinweis zur Fristgefährdung; die Bearbeitungsverantwortung bleibt beim zuständigen VP beziehungsweise seiner wirksamen Aufgabenvertretung. Unter **Team-Aufgaben** bleibt der vorhandene Vorgang mit seiner Frist sichtbar. Innerhalb derselben Ansicht wird kein zweiter Vorgang angelegt. **Auswahl → Fristwarnungen** filtert die anstehenden Hinweise. Als Arbeitstage zählen Montag bis Freitag ohne NRW-Feiertage. Der tatsächliche Ablaufzeitpunkt bleibt unverändert, auch wenn er auf einen freien Tag fällt.

Bei kurzfristiger Erfassung erscheint der Hinweis sofort im bereits erreichten Warnfenster. Nach Fristablauf bleibt der Vorgang als überschritten sichtbar. Die Hinweise werden beim Laden beziehungsweise Aktualisieren des CRM berechnet; der Arbeitskorb aktualisiert sich bei sichtbarer Seite regelmäßig. E-Mail- und Pushnachrichten werden dadurch nicht versendet. Asana-Fristen werden weiterhin nicht automatisch importiert; eine Warnung setzt die bewusste Erfassung im CRM voraus.

Nach der tatsächlichen Bearbeitung **Frist gewahrt** wählen, die Fundstelle des Nachweises angeben, die Bestätigung setzen und **Friststand speichern** wählen. Bei belegtem Entfall **Frist entfallen** wählen und entsprechend begründen und bestätigen. Warnungen verschwinden danach; der übrige Vorgang bleibt bis zu seiner eigenen Erledigung offen. Ein Vorgang mit noch offener tatsächlicher Frist kann nicht geschlossen werden. Änderungen an Frist oder Quelle sowie Korrekturen eines bestätigten Abschlusses benötigen einen nachvollziehbaren Grund. Der Verlauf bewahrt den vorherigen Stand mit Person und Zeitpunkt. Beendete Vorgänge bleiben schreibgeschützt; eine bloße Aufgabenvertretung erteilt keine zusätzlichen Befugnisse zur Änderung der allgemeinen Fallfrist.

Die Fristverwaltung verwendet die bestehende CRM-Sitzung und die Berechtigung des jeweiligen Vorgangs. Fachliche Änderungen werden mit Feldmetadaten protokolliert; Quellen, Nachweise und Begründungstexte werden nicht ins Betriebstagebuch kopiert. Die Einführung legt keine künstlichen Fristen oder Erledigungen für bestehende Fälle an.

## Schlanke Navigation und Arbeitstag

Die interne Navigation zeigt nur die für die angemeldete Rolle freigegebenen Bereiche. **Qualitätssicherung** ist für Admin und Backoffice ein eigener Hauptpunkt. Vertriebspartner bearbeiten ihre zugeordneten QM-Maßnahmen über Start. **Team → Teamübersicht** bietet wieder **Liste und Teamstruktur**; vorhandene Demo-Zuordnungen im selben Browser bleiben erhalten. Die Teamübersicht ist weiterhin als Demo gekennzeichnet und versendet keine echten Nachrichten. Das geschützte Betriebstagebuch bleibt separat im Adminbereich.

Die **Seitenleiste** lässt sich am rechten Rand mit der Maus zwischen 200 und 440 Pixeln skalieren. Auf kleineren Bildschirmen begrenzt die verfügbare Arbeitsfläche die Breite. Die Einstellung wird je Nutzer im jeweiligen Browser gespeichert. Mit Tab den Trennrand fokussieren und mit Pfeil links/rechts verändern; Umschalt vergrößert den Schritt. Pos1/Ende setzen die Grenzen, Doppelklick die Standardbreite. Auf Mobilgeräten bleibt das aufklappbare Menü erhalten.

## Kundenübersicht

Die Kundenakte ist als zusammenhängende Arbeitsmaske gestaltet: oben Kundenname, Vorgang und Prozessschritt sowie die Reiter, darunter Stammdaten und Betreuung. Feldbezeichnung und Wert stehen in klar abgegrenzten Zeilen. Mobilnummer, Telefon, E-Mail und Anschrift sind direkt sichtbar; vorhandenes Geburtsdatum, Beruf und Arbeitgeber werden ergänzt. Neben jeder hinterlegten Rufnummer, E-Mail und Anschrift kopiert das kleine Kopiersymbol ausschließlich den jeweiligen Wert. Die Anschrift wird mit Zeilenumbruch kopiert. Ein Häkchen bestätigt den Erfolg. Ist die Zwischenablage im Browser gesperrt, wird der Wert markiert und kann manuell kopiert werden. Telefon und E-Mail bleiben direkt anwählbar. Bearbeiten öffnet das jeweilige Formular. Speicherung wird erst nach bestätigter Serverantwort angezeigt; bei Fehlern bleiben Eingaben erhalten.

Kundenname, Beratungsvorgang und aktueller Prozessschritt bleiben oben sichtbar. Es gibt genau eine Vorgangsauswahl. Neue Beratung beziehungsweise Schaden aufnehmen wird direkt in dieser Auswahl gewählt. Im Reiter Schadenfälle zeigt der Kopf den ausgewählten Schadenfall und dessen Bearbeitungsschritt. Ohne explizite Auswahl wird ein offener Vorgang vor pausierten oder beendeten Vorgängen angeboten; eine bewusst gewählte vorhandene Beratung bleibt ausgewählt. Noch ladende oder fehlgeschlagene Daten werden nicht als leerer Prozess ausgegeben.

Nächste Aktion zeigt die geplante Handlung, Termin und Zuständigkeit. Fehlende Planung wird in einem einzigen ruhigen Hinweis zusammengefasst. Kein roter Sammelpunkt auf Übersicht. Über Bearbeiten werden Aktion, Wiedervorlage und gegebenenfalls die zulässige Zuständigkeit geändert. Der ursprüngliche Bearbeitungsstand mit Version bleibt während des geöffneten Formulars fest; zwischenzeitliche Änderungen müssen neu geladen werden. Doppelte Speicherung wird während eines laufenden Speicherns unterbunden.

Der frühere Reiter Kundenakte heißt Dokumente. Verträge, Angehörige beziehungsweise Mitarbeiter, Schadenfälle und Berechtigungen behalten ihre eigenen Bereiche. Die Tabzeile bleibt auf schmalen Bildschirmen einzeilig und ist seitlich scrollbar. Erweiterte Angaben öffnen führt direkt zu den vorhandenen Zusatzangaben; dort liegt auch Kunden-App · Budget mit den bisherigen Freigaben. Bank-, Identifikations- und sonstige Zusatzdaten stehen nicht in der täglichen Übersicht. Bestehende Rollen-/PIN- und serverseitige Zugriffsrechte bleiben maßgeblich.

Bei Interessenten korrigieren Admin und Backoffice die vorhandenen gemeinsamen Kontaktangaben über denselben Bearbeiten-Button. Die Anmeldeadresse wird weiterhin über die bestehende Benutzerverwaltung geändert. VP erhalten durch diese Ansicht keine zusätzlichen Stammdatenrechte.

**Start → Mein Arbeitstag** zeigt eigene offene CRM-Vorgänge, zugeordnete QM-Maßnahmen und zugeordnete ISO-Bearbeitungen. Heute fällige und überfällige Aufgaben sowie fehlende Planung lassen sich filtern. Über **Eigene Aufgaben** und **Team-Aufgaben** wird der Arbeitskorb getrennt, jeweils mit Aufgabenanzahl. Führungskräfte sehen Team-Aufgaben ihrer unterstellten VP einschließlich weiterer Führungsebenen. Admin und Backoffice sehen die übrigen freigegebenen Team-Aufgaben einschließlich noch nicht zugeordneter Arbeit. Team-Aufgaben zeigen verantwortliche Person und Fälligkeit; ein Klick öffnet die bestehende Bearbeitung. Eigene Aufgaben bleiben ausschließlich der angemeldeten Person zugeordnet. Ein Klick führt zum Vorgang oder zur Maßnahmenbearbeitung. Asana-Aufgaben werden nicht automatisch übernommen; tatsächliche externe Fristen werden weiterhin anhand ihrer Quelle geprüft.

## Doppelte Kundenakten und Freigabe von Neuanlagen

Bei einer möglichen doppelten Kundenakte wird keine neue Akte angelegt. Übereinstimmender normalisierter Name, E-Mail-Adresse oder ausreichend lange Rufnummer lösen eine Backoffice-Prüfung aus; gemeinsame Kontaktdaten beweisen noch keine Personenidentität. Nach Anlegen zeigt das Formular den offenen Prüfantrag. Unter Neuanlagen auf Start und in der Kundenverwaltung sehen VP ihre eigenen Anträge, Admin und Backoffice die Prüfliste. Nur das Backoffice kann freigeben. Entscheidung auswählen, kurz für den Anfragenden begründen und Entscheidung bestätigen. Neue Akte freigeben und anlegen erstellt genau eine Akte mit der vorgesehenen verantwortlichen Person. Bestehende Akte verwenden dokumentiert den Verweis, erteilt aber keine neuen Zugriffsrechte. Neuanlage ablehnen legt keine Kundenakte an. Erledigte anzeigen öffnet die bisherigen Entscheidungen; Datum und bestätigende Person bleiben nachvollziehbar. Kunden laden erscheint nur bei bestehender Zugriffsberechtigung. Änderungen im Trefferbestand erfordern eine erneute Sichtung. Bei Fehlern bleiben die Begründung und die gewählte Entscheidung erhalten.

## Maßnahmen kompakt bearbeiten

Im Reiter Maßnahmen zuerst den Prozessschritt wählen. Jede Maßnahme hat eine kompakte Zeile mit Status und Unterlagen. Erledigte Maßnahmen sind zusammenklappbar; eine neue Änderung bleibt bis zum Speichern in ihrer bisherigen Gruppe. Unterlagen öffnet nur den Bereich dieser Maßnahme. Fehlende Pflichtunterlagen werden angezeigt und verhindern den Schrittabschluss. Nicht erforderlich braucht eine Begründung. Notizen, Schrittoptionen und Weitere Unterlagen zum Schritt gezielt aufklappen. Schritt speichern bestätigt die Eingaben; Änderungen offen bleibt bis dahin sichtbar. Vor der Bearbeitung von Unterlagen offene Änderungen im Schritt speichern. Vorgangsdaten, tatsächliche Frist, Spezialistenübergabe und Verlauf stehen darunter; dringende tatsächliche Fristen warnen weiterhin automatisch.

## Rote Punkte in der Kundenakte

Ein ruhiger roter Punkt direkt neben einem Reiternamen bedeutet: Hier besteht noch notwendige Bearbeitung. Beim Öffnen des Reiters erscheint eine kurze Erklärung. Die Hinweise berücksichtigen nur zugängliche offene Vorgänge und den aktuellen Prozessschritt. Künftige Schritte werden nicht pauschal als unerledigt markiert.

Die **Übersicht** trägt keinen roten Sammelpunkt. Fehlende Aktion, Wiedervorlage oder aktive Zuständigkeit werden unter Nächste Aktion in einem einzigen Planungshinweis zusammengefasst.

- **Maßnahmen:** Pflichtmaßnahmen des aktuellen Beratungsschritts oder die Abschlussbestätigung sind offen.
- **Schadenfälle:** ein aktueller Schadenbearbeitungsschritt ist offen.
- **Kundenakte:** eine ausdrücklich vorgeschriebene Unterlage fehlt oder eine begonnene Ablage ist noch nicht bestätigt.

Leere optionale Vertrags-, Angehörigen- oder Mitarbeiterbereiche erzeugen keine Warnung. Hinweise ändern keine Berechtigung und benötigen zum bloßen Lesen keine zusätzliche PIN. Beim Kundenwechsel werden die Hinweise neu geladen; ein Fehler wird nicht als erledigte Arbeit dargestellt.

## Maßnahmen und Schrittabschluss

Im eingebetteten Kunden- und Schadenprozess wird der Schrittstatus aus den Maßnahmen abgeleitet. **Nicht erforderlich** braucht eine fachliche Begründung; für den Entfall des gesamten Schritts gibt es eine eigene Ausnahme. Das bewusste Speichern bleibt erforderlich. Besondere Abschlussbedingungen wie Kontaktergebnis, vorherige Schritte, Bewertung und Betreuungstermin werden weiterhin geprüft. Ein erneutes Öffnen eines abgeschlossenen Schritts benötigt den vorgesehenen Grund.

Admin kann unter **Kunden → Vorlagen → Pflichtunterlagen je Maßnahme** für neue Vorgänge ausdrücklich festlegen, dass ein zugeordneter Nachweis erforderlich ist. Backoffice und Vertrieb können diese zentralen Vorgaben nicht ändern. Bestehende Vorgangsvorlagen werden nicht rückwirkend umgeschrieben. Der Server verhindert einen Schrittabschluss ohne die vorgeschriebene bestätigte Unterlage; eine begründete nicht erforderliche Maßnahme ist davon ausgenommen.

Bei Backoffice-Aufträgen wird die Bearbeitung in Asana abgehakt. Der betreuende VP kann den Stand dort einsehen oder beim Backoffice nachfragen und entscheidet über den endgültigen Abschluss im Kundenprozess. Dafür werden die bestehenden Maßnahmen und **Schritt speichern** verwendet. Eine erledigte Asana-Aufgabe beendet den CRM-Kundenprozess nicht automatisch und sendet keine Abschlussnachricht. Fehlende Versichererbestätigungen bleiben mit nächster Aktion und Wiedervorlage offen. Diese Arbeitsregel erfordert keine zusätzliche Freigabemaske.

## Qualitätssicherung

Unter dem Hauptpunkt **Qualitätssicherung** gibt es vier Arbeitsbereiche:

1. **Prüfen:** Prüfaufträge aus Bewertungen, Prüfregister und Nachprüfungen. Die fachliche Stichprobe wird tatsächlich durch die zuständige Person durchgeführt. Eine allgemeine Abweichung wird zusammen mit einer Maßnahme, aktiver Verantwortungszuordnung und Fälligkeit gespeichert. Wiederholtes Speichern desselben Prüfvermerks erzeugt keinen zweiten Nachweis. Nachprüfungen bleiben verknüpft.
2. **Maßnahmen:** Verantwortung, Termin und Status führen. Für die Wirksamkeitsprüfung Umsetzung und Erfolgskriterium, bei Korrekturmaßnahmen zusätzlich die Ursache festhalten. Ein bestätigter Abschluss braucht tatsächliches Prüfdatum und Wirksamkeitsbeleg. Vertriebspartner bearbeiten zugeordnete Maßnahmen über Start; Admin oder Backoffice bestätigen Abschluss und begründeten Entfall. Das Speichern eines Prüfvermerks allein schließt eine andere Maßnahme nicht automatisch.
3. **ISO 9001:** alle **52 zusammengefassten Gesprächspunkte** aus LA-QM-GB, Stand 02.11.2026. Historische Ausgangslage und damalige Einordnung bleiben getrennt vom aktuellen Prüfstand. Ein Klick auf den Haken öffnet die Nachweiserfassung. Zum Abhaken sind aktuelle Evidenz, tatsächliches Prüfdatum und Verantwortung erforderlich; offene zugeordnete Maßnahmen müssen geklärt sein. Neue offene Maßnahmen machen eine frühere Bestätigung erneut prüfbedürftig. Nicht zutreffend wird begründet und separat ausgewiesen. Die Liste ist keine vollständige Normcheckliste und keine Erfüllungsquote.
4. **Dokumentenlenkung:** Unternehmensdokumente mit ID, Version, Fundstelle und Verantwortung erfassen. Freigaben und Rücknahmen bestätigt Admin. Für allgemeine Unterlagen wird die Freigabe der zuständigen externen Stelle, insbesondere des Wohlstandskollektivs, belegt. Freigegebene Metadaten werden nicht still überschrieben; Änderungen erhalten eine neue Fassung. Die Freigabe einer neuen Fassung nimmt die vorherige Arbeitsfassung zurück.

## Dokumentbereiche und Kürzel

Die Dokumentenlenkung trennt Kundenakquise, vier Beratungsbereiche und sonstige Unternehmensunterlagen:

| Bereich | Vorhandene Vorlagen | Noch vorgesehen |
| --- | --- | --- |
| AK Kundenakquise | Noch keine | PDFs, PowerPoint-Präsentationen und weitere Akquiseunterlagen |
| 01 Strategiegespräch | Noch keine | Dokumente werden später hochgeladen |
| 02 Ausarbeitung | Vertragsbestandsaufnahme; Bedürfnispyramide für finanzielle Sicherheit; Anlagestrategie Core-Satellite | Eine weitere PDF |
| 03 Konzeptgespräch | Maklerunterlagen komplett; Antragserfassungsbogen | Weitere PDFs |
| 04 Laufende Betreuung | Noch keine | Dokumente werden später hochgeladen |
| SO Sonstige | Vorhandene allgemeine Unternehmensdokumente mit bisherigen Kürzeln | Allgemeine Formulare, Skripte und Organisationsunterlagen außerhalb des Kundenprozesses |

Die Dokumentnummerierung lautet **Bereich–Art_Name**. **AK** kennzeichnet Kundenakquise, **SO** Sonstige. Allgemeine Unternehmensunterlagen ohne Zuordnung zu AK oder einem Beratungsschritt stehen gesammelt unter Sonstige. Bestehende IDs und Freigaben werden dabei nicht umbenannt. Neue sonstige Dokumente beginnen beispielsweise mit **SO-FO_** oder **SO-SKR_**. **FO** bedeutet Formular, **IB** Informationsblatt, **PR** Präsentation, **UP** Unterlagenpaket, **SKR** Skript, **FL** Flyer und **DO** allgemeines Dokument. Ein Bestellformular bleibt **FO**; Materialbestellung ist sein Verwendungszweck. Dafür werden keine eigenen Arten VK oder MBS benötigt. So heißt die Vertragsbestandsaufnahme **02-FO_Vertragsbestandsaufnahme**. Die Anlagestrategie ist ein Informationsblatt, das Maklerunterlagen-Paket ein Unterlagenpaket. Umlaute werden in Dateinamen als ae, oe und ue geschrieben. Numerische Versionsangaben bleiben zusätzlich im Download-Dateinamen erhalten, beispielsweise **02-FO_Vertragsbestandsaufnahme_V1-1.pdf**. Version, Verantwortung und Freigaben stehen separat im Register.

Über **Dokument erfassen → Dokumentbereich** lässt sich für weitere Unterlagen ein Bereich wählen. Das Kürzel wird vorbereitet. Unter **Dokumentart** Formular, Informationsblatt, Präsentation, Unterlagenpaket, Skript, Flyer oder Dokument wählen; danach Namen, tatsächliche Fassung und Ablageort ergänzen. Zum Beispiel **AK-PR_Unternehmensvorstellung**, **AK-SKR_Gespraechsleitfaden**, **AK-FL_Unternehmensflyer** oder **04-FO_Betreuungsgespraech**. PDFs und PowerPoint-Dateien im Format **.pptx** lassen sich direkt zur gespeicherten Entwurfsfassung hochladen. Für weitere externe Formate wird der eindeutige Ablageort der jeweiligen Fassung angegeben. Für eine vorhandene Beratungsvorlage die Vorlagenauswahl benutzen, damit ihre Freigabe mit der tatsächlichen PDF verknüpft bleibt. Allgemeine Unternehmensdokumente ohne Prozessnummer stehen unter **Sonstige**. Im Editor kann für neue Unterlagen **SO · Sonstige** gewählt werden; **Sonstige · bisheriges / eigenes Kürzel** erhält vorhandene IDs unverändert.

Die Felder **Noch nicht hochgeladen** sind Platzhalter. Sie enthalten keine PDF und stellen keine erfasste oder freigegebene Dokumentenfassung dar. Zum direkten Upload die Fassung zunächst als Entwurf speichern und anschließend unter **Datei dieser Fassung** die Datei auswählen. Bereits abgelegte Kundenunterlagen bleiben unter ihrem bisherigen Dateinamen erhalten. Die Nummern gliedern die Dokumentablage; die vollständige Kundenpipeline wird weiterhin mit ihren bisherigen Schritten geführt.

## Versionskennzeichnung im Dokument

Die ISO-9001-Dokumentenlenkung verlangt eine geeignete Identifikation und Lenkung, keine bestimmte Fußzeile auf einer bestimmten Seite. Eine Kennzeichnung nur auf der letzten Seite kann bei einem eindeutig zusammengehörenden vollständigen Dokument ausreichen. Die bloße Versionsnummer ersetzt Prüfung, Freigabe und Änderungslenkung jedoch nicht. Bei einzeln weitergegebenen oder gedruckten Seiten muss ihre Fassung ebenfalls zuordenbar bleiben.

Als praktische Unternehmensregel empfiehlt sich **Dokumentkürzel | Version | Seite X/Y** auf jeder Seite; ausführliche Freigabeangaben können auf der letzten Seite stehen. Dies ist eine Empfehlung zur sicheren Zuordnung und keine von ISO vorgeschriebene Seitengestaltung. Versionsnummer im Dateinamen und im Register müssen zur tatsächlichen Datei passen. Grundlage: [ISO/TC 176, Guidance on documented information](https://www.iso.org/files/live/sites/isoorg/files/archive/pdf/en/documented_information.pdf).

## Verwaltung → Bestellungen

**Bestellungen** steht direkt neben **Head Quarter** in der Verwaltung. Ein Direktzugriff im Head Quarter öffnet denselben Bereich. Alle aktiven internen Rollen können eigene Materialbestellungen erfassen; Kunden haben keinen Zugang. Der Vorgang gehört zur internen Materialverwaltung und zu keinem Kundenprozessschritt.

1. **Neue Bestellung** öffnet das Onlineformular **Materialbestellung**, ohne zusätzliche Kategorie- oder Kürzelanzeige. Die bestellende Person wird aus dem eigenen Konto übernommen und lässt sich nicht auf eine fremde Person umstellen. Anfangs stehen Bestellbedarf mit Artikeln und Mengen sowie Angaben zur Ausführung zur Verfügung. **Entwurf speichern** sichert einen Zwischenstand ohne Weitergabe. Entwürfe bleiben nur für die bestellende Person sichtbar.
2. **Vertriebspartner:** Pflichtfelder ergänzen, Weitergabedatum eintragen und **Weitergabe an Backoffice** wählen. Der Eintrag erscheint innerhalb des CRM bei den Aufgaben des Backoffice. Die gespeicherte Weitergabe ist noch keine Freigabe zum Bestellen.
3. **Backoffice:** Bestellung öffnen, Inhalt prüfen und mit tatsächlichem Datum über **Geprüft · zur Freigabe weitergeben** an die Geschäftsführung übermitteln. Fehlende Angaben werden über **Mit Begründung zurückgeben** bei der bestellenden Person angefordert.
4. **Geschäftsführer / Admin:** Unter **Meine Aufgaben** die vorgelegte Bestellung öffnen und **Bestellung freigeben** wählen oder begründet zurückgeben. Freigabezeitpunkt und handelnde Person werden serverseitig festgehalten. Das Backoffice kann keine finale Freigabe erteilen.
5. **Backoffice:** Nach Freigabe die Bestellung tatsächlich beim Lieferanten auslösen. Tatsächliches Bestelldatum und Bestellnachweis eintragen, dann unter **Bearbeitungsstand → Bestellung getätigt** wählen. Das CRM selbst bestellt nichts beim Lieferanten. Admin kann die Ausführung einer freigegebenen Bestellung ebenfalls dokumentieren.

6. **Empfang / Übergabe:** „Bestellung getätigt“ ist ein offener Zwischenstand. Das Backoffice behält die Aufgabe zur Nachverfolgung. Erst wenn das Material vollständig und korrekt angekommen beziehungsweise übergeben ist, hakt die bestellende Person, das Backoffice oder der Admin **Erledigt** ab. Der Server speichert die bestätigende Person und den Zeitpunkt. Der Vorgang verschwindet aus den offenen Aufgaben und Bestellungen; im Filter **Erledigt** sowie im Verlauf bleibt er abrufbar. Die Lieferantenbestellung wird dadurch nicht erneut ausgelöst.
7. **Fehlerhaftes Abhaken:** Admin oder Backoffice können im erledigten Vorgang **Erledigung korrigieren** öffnen und einen kurzen Grund angeben. **Erledigung aufheben** setzt auf „Bestellung getätigt“ zurück und bringt die Aufgabe zurück. Frühere Bestätigungen bleiben im Verlauf erhalten.

**Eigene Bestellungen der Geschäftsführung:** Nach Ausfüllen **Eigene Bestellung freigeben** wählen. Damit erteilst du ausdrücklich selbst die Freigabe; eine weitere Person ist nicht nötig. Das Backoffice erhält die freigegebene Bestellung zur Ausführung. **Eigene Bestellungen des Backoffice** gehen über **Zur Freigabe an Geschäftsführung** direkt an den Admin. Sie benötigen dessen Freigabe ebenso wie Bestellungen der Vertriebspartner.

Die Filter **Meine Aufgaben**, **Offene Bestellungen**, **Bestellung getätigt**, **Erledigt** und **Alle zugänglichen Bestellungen** berücksichtigen die Rolle. Vertriebspartner sehen ausschließlich eigene Bestellungen. Admin und Backoffice sehen übermittelte Bestellungen sowie eigene Entwürfe. Eine Suche nach Person, Bestellbedarf oder Nummer und eine seitenweise Anzeige erschließen den Bestand. Die Weiterleitung ist eine CRM-interne Aufgabenzuordnung; es werden dabei keine E-Mails oder externen Nachrichten versendet.

Unter **Start → Eigene Aufgaben / Team-Aufgaben** erscheinen dieselben offenen Bestellungen. Entwürfe und Rückgaben liegen bei der bestellenden Person, Prüfung sowie Bestellung und Nachverfolgung beim Backoffice, Freigaben bei der Geschäftsführung. Überwachte eigene Bestellungen, bei denen eine andere Rolle am Zug ist, stehen unter Team-Aufgaben. Der direkte Aufruf öffnet den richtigen Bestellvorgang. Erledigte Bestellungen sind in beiden offenen Aufgabenansichten entfernt. Es werden keine fiktiven Fälligkeiten ergänzt.

Im Bestellfenster stehen Status, Inhalt und Verlauf mit handelnden Personen und Daten. Zu Weitergabe, Freigabe und Bestellausführung bleibt der damalige Bestellinhalt als Nachweis erhalten. Eine Rückgabe nimmt die Freigabe zurück; die bestellende Person korrigiert den Entwurf und startet die Weitergabe erneut. Ein zurückgegebener Inhalt wird nicht unter alter Freigabe bestellt.

### Bestellformular konfigurieren

Nur Admin erreicht **Formular konfigurieren**. Bis zu zwölf Felder lassen sich anlegen, benennen, entfernen und in ihrer Reihenfolge ändern. Unterstützt werden Text, mehrzeiliger Text, Zahl, Datum, Auswahlliste und Checkbox. Pflichtfelder und bei Auswahllisten bis zu zwanzig eindeutige Optionen werden im System festgelegt. **Formular speichern** legt eine neue Konfigurationsfassung an; das ist keine nachträgliche fachliche Bestätigung bestehender Bestellungen. Bereits angelegte Bestellungen behalten ihre eigene Formularfassung und Werte. Das unangepasste Ausgangsformular wird als **Systemvorlage** bezeichnet; eine individuelle Konfiguration oder formale ISO-Freigabe wird dafür nicht behauptet.

Das Formular ist direkt online verfügbar. Ein gesonderter Blanko-PDF-Upload ist für diesen Bestellablauf nicht erforderlich. Im Bestellformular wird keine zusätzliche Kategorie- oder Dokumentkürzelanzeige eingeblendet. Bestehende interne Kennungen bleiben als technische Referenz erhalten. Andere allgemeine Unternehmensunterlagen können unter **Sonstige (SO)** geführt werden. Fachliche Dokumentenfreigaben werden weiterhin in der Dokumentenlenkung nachgewiesen.

### Bezug zum Partner-Onboarding

Im **Kick-off** bleibt der Punkt **Materialbestellung** erhalten. Dort bestätigt Admin oder Backoffice zunächst die tatsächliche Anforderung des Vertriebspartnervertrags mit Datum und Versandverweis. **Bestellformular ausfüllen** öffnet danach das zentrale Formular mit Bezug zu dieser Einarbeitungsakte. Die tatsächliche Weitergabe der Bestellung erfüllt den Onboarding-Punkt; finale Freigabe und Ausführung laufen anschließend im Bestellbereich weiter. Ein dokumentierter Entfall wird durch Admin oder Backoffice begründet. Bereits abgeschlossene Kick-offs werden nicht nachträglich verändert.

Allgemeine spätere Materialbestellungen sind jederzeit unabhängig von einer Vertragsanforderung unter **Bestellungen** möglich. Geschäftliche Änderungen an Formularfassungen, Bestellinhalt, Weitergabe, Freigabe, Ausführung und Erledigung werden mit handelnder Person und geänderten Feldnamen im geschützten Betriebstagebuch erfasst. Rohinhalte und Bestellnachweise werden nicht ins Journal kopiert; Softwareveröffentlichungen erzeugen keine Journaleinträge.

## Onboarding: Akquise & Gesprächsführung

Offene zugeteilte Zwischenaufgaben werden auch im zentralen Arbeitskorb unter **Eigene Aufgaben / Team-Aufgaben** geführt. Der direkte Einstieg öffnet den betreffenden Onboarding-Tag. Beim Weitergehen oder Tagesabschluss erscheint ein Hinweis auf fällige offene Aufgaben. An Tag 1 und 2 können sie auf den unmittelbar nächsten Tag übernommen werden. Ab Tag 3 ist ein ausdrücklich bestätigter besonders wichtiger Grund erforderlich; nach dieser Ausnahme ist kein weiterer Aufschub möglich. Am nächsten Tag müssen diese Aufgaben erledigt werden. Fällige ungeklärte Aufgaben sperren den Tagesabschluss, alle offenen erforderlichen Zwischenaufgaben den gesamten Onboardingabschluss. Dateien und Notizen bleiben an der ursprünglichen Aufgabe, Verschiebungen in ihrem Verlauf. Historische abgeschlossene Einarbeitungen bleiben unverändert. Die ausführlichen Schritte stehen in **LA-HB-CRM-BEWERBUNG-001**.

Unter **Team → Partner-Onboarding** gibt es die Bereiche **Einarbeitungsakten** und **Akquise & Gesprächsführung**. Die Materialsammlung zeigt allen aktiven internen Rollen ausschließlich aktuell freigegebene AK-Fassungen. Sie verwendet denselben Registereintrag und dieselbe Datei wie die Dokumentenlenkung. Entwürfe und zurückgenommene Fassungen sind kein Arbeitsmaterial für Vertriebspartner. Admin und Backoffice erreichen den Upload über **Unterlage hinterlegen** oder über die Dokumentenlenkung; ausschließlich Admin bestätigt Freigaben und Rücknahmen.

1. Bereich **AK Kundenakquise** und Dokumentart wählen. Kürzel, Titel, tatsächliche Version und Verantwortung ergänzen. Über **Entwurf speichern** die Fassung anlegen; das Fenster bleibt für den Upload geöffnet.
2. Unter **Datei dieser Fassung → PDF / PowerPoint hochladen** die umbenannte Datei wählen. Erlaubt sind **PDF und PPTX ohne Makros bis 25 MB**. Der Dateiname beginnt mit dem Dokumentkürzel, etwa **AK-PR_Unternehmensvorstellung_V1-0.pptx**. Der Upload wird der gespeicherten Fassung zugeordnet. Geänderte Kürzel und Versionsangaben vor dem Upload als Entwurf speichern.
3. Datei prüfen. PDF ist in der Vorschau und als Download verfügbar; PPTX wird heruntergeladen und in PowerPoint geöffnet. Admin ergänzt den Freigabevermerk und den tatsächlichen Geltungsbeginn, wählt **Freigegeben** und speichert. Erst dann erscheint die Unterlage in der Materialsammlung.
4. Für eine überarbeitete freigegebene Datei **Neue Fassung erfassen** verwenden. Die Freigabe der neuen Fassung nimmt die alte Arbeitsfassung zurück. Die alte Datei bleibt als Nachweis für Admin und Backoffice erhalten. Eine frühere Dateizuordnung wird nicht in eine neue Fassung kopiert.

Die Datei ist geschützt gespeichert. Freigegebene und zurückgenommene Dateien werden nicht überschrieben oder ausgetauscht. Dateien eines Entwurfs können über **Datei entfernen** gelöscht werden. Scheitert ein Upload, dieselbe Datei nochmals auswählen oder den offenen Upload entfernen. Solange ein Upload beziehungsweise eine Entfernung unvollständig ist, wird keine Freigabe zugelassen. Ein Fehler wird sichtbar gemeldet. Direkte Uploads werden nicht zusätzlich als externe Arbeitskopie benötigt.

Vorhandene freigegebene Unterlagen mit externem HTTPS-Datei-Link können ebenfalls über die Materialsammlung geöffnet werden. Bei einem lokalen Ablageort wird dieser angezeigt und lässt sich kopieren; der Zugriff auf diesen Speicherort muss separat bestehen. Neue Pflichtprüfungen oder automatische Schulungsbestätigungen entstehen durch die Materialsammlung nicht. Benötigte Übungen und praktische Freigaben werden weiterhin in der jeweiligen Einarbeitungsakte dokumentiert.

Dateireservierung, Uploadbestätigung und Änderungen der Dateizuordnung werden im geschützten Betriebstagebuch mit handelnder Person und geänderten Feldnamen erfasst. Dateiinhalte, PDF-Texte und technische Softwareveröffentlichungen werden dort nicht eingetragen.

## Beratungsvorlagen und Freigaben

Für die fünf integrierten Beratungsvorlagen ist die dokumentierte Freigabe an einen Fingerabdruck der konkreten PDF- und Formularfassung gebunden. Noch nicht im Register erfasste Vorlagen bleiben als **ungeprüfte Bestandsfassung** gekennzeichnet. Nach Beginn der formalen Lenkung werden Entwürfe, zurückgenommene und abweichende Fassungen für Backoffice und Vertrieb nicht als Arbeitsvorlagen ausgeliefert. Admins können sie zur Prüfung öffnen. Fällt die Freigabeprüfung aus, wird keine unbestätigte Freigabe angenommen.

Die alten gespeicherten Kundenunterlagen bleiben im Vorgang erhalten. Für andere Unternehmensdokumente verwaltet das Register den Nachweis; die tatsächliche Ablage und Rücknahme externer Kopien werden an der angegebenen Fundstelle durchgeführt. Ein Registereintrag allein ersetzt diese Arbeit nicht.

## Nachweise und Weiterentwicklung

Die CRM-Bedienhilfe hat Kursfassung 2. Persönliche Lernstände der Fassung 1 bleiben erhalten; die neue Fassung beginnt getrennt. Selbstbestätigung ersetzt weiterhin keine praktische Freigabe im Partner-Onboarding.

Geschäftliche Änderungen an Kontakt- und Stammdaten, ISO-Prüfständen, Maßnahmen und Dokumentenfassungen werden mit Zeitpunkt, handelnder Person und geänderten Feldnamen im geschützten Betriebstagebuch erfasst. Softwareveröffentlichungen erzeugen keine Journaleinträge. Kundenbezogene Maßnahmen werden vor dem vorgesehenen Aktenabschluss innerhalb der exportierten Vorgänge gesichert und bei der vorgesehenen Falllöschung mit entfernt.

Noch tatsächlich auszuführen sind unter anderem Aktenprüfungen, Freigaben, Zielmessungen, interne Audits, Managementbewertungen, Berechtigungsabgleiche und sichere Wiederherstellungstests. Der Systemausbau bestätigt keine dieser fachlichen Tätigkeiten als erledigt.

## Zentrale Dokumente im Prozess (14.11.2026)

Unter Verwaltung → Vorlagen & Prozesse → Dokumente & Vorlagen wird eine allgemeine Vorlage einmal erfasst, hochgeladen und mit tatsächlichem Freigabenachweis freigegeben. Das gilt auch für interne Formulare, die nicht zum Kundenprozess gehören. Der Admin wählt unter Kundenprozess oder Bewerbung & Onboarding aus, welche zentrale Vorlage an einem Schritt, Checkpunkt oder einer Zwischenaufgabe bereitsteht. Es entsteht keine zweite allgemeine Upload-Ablage.

In der Akte öffnet Dokument öffnen die Vorlage. Die verwendete Dokumentenfassung und ihr Fingerabdruck werden festgehalten. Integrierte Onlineformulare lassen sich direkt ausgefüllt ablegen; weitere PDFs oder PowerPoint-Dateien werden heruntergeladen, bearbeitet und als fertige PDF bis 10 MB in derselben Akte abgelegt. Die Dateikarte zeigt die Vorlagenversion. Ein Dokumentaufruf bestätigt keine fachliche Erledigung. Neue Freigaben überschreiben keine gespeicherten persönlichen Unterlagen.

Bei den vier Standardaufträgen kann die Ausgabe mit geprüften Beraterangaben gewählt werden. Im Onboarding gelten die Daten der jeweiligen Person, im Kundenvorgang die der zuständigen Person. Fehlende geprüfte Angaben werden gemeldet. Andere hochgeladene Dateien erhalten dadurch keine automatische Online-Feldzuordnung. Vorhandene integrierte Vorlagen ohne dokumentierte Freigabe bleiben ausdrücklich mit Freigabe offen bezeichnet.

## Zielbilder und mobile Kunden-App (14.11.2026)

Kunden wählen unter Ziele mehrere Bilder für Ruhestand, Traumauto, Eigenheim und Weltreise aus und speichern sie mit den Gesprächszielen. Die ausgewählten Bilder erscheinen auf der Startseite. Bereits zugeordnete Investmentziele erscheinen zusätzlich mit echtem Bestandswert, Zielbetrag, Monatsbeitrag und Fortschritt. Über Ziel bearbeiten werden Bild und Zielbetrag über denselben vorhandenen Bearbeitungsweg geändert. Ein Wunschbild ohne Investmentzuordnung zeigt keinen erfundenen Kontostand.

Die mobile Darstellung nutzt die Gerätebreite, aktuelle Bildschirmhöhe und Sicherheitsabstände. Größere Eingabeschrift verhindert das typische automatische Fokus-Zoomen auf Mobilgeräten; Doppeltipp-Zoom wird reduziert. Nach Installation über die App-Installation startet die Anwendung ohne normale Browserleiste. Bewusste Vergrößerung und Browserfunktionen können vom Betriebssystem weiterhin zugelassen werden. Ein Budgetbereich mit Einnahmen, Ausgaben und Rücklagen ist mit diesem Stand noch nicht umgesetzt.

## Kundendokumente und freiwilliger Einstieg

Unter **Kunden → Kunde → Kundenakte → Dokumente für die Kunden-App** stellen VP,
Admin und Backoffice Unterlagen bereit. Ein ausgewählter Vertrag erhält seine
Dokumente direkt; ohne Zuordnung erscheinen sie in **Allgemeine Dokumente**
innerhalb der Vertragsübersicht. Der Kunde kann allgemeine Unterlagen einem
eigenen Vertrag zuordnen. Glocke, Hinweise an Verträgen und freiwillig aktivierter
Handy-Push informieren über neue Dateien. Zugriff und Freigabe bleiben geschützt.

Die Basis ist **https://loewenass.pillig-koeln.de**. Mitarbeiter melden sich unter
**/crm/partner** an. Für Kunden gibt es **/app/login** und **/app/registrierung**.
Partnerkonten werden beim Kick-off angelegt und per persönlicher Einladung unter
**/crm/partner/registrierung** aktiviert. Neue automatische Partner-Einladungen
verwenden diesen persönlichen Aktivierungsweg. Bereits versandte Einladungen
behalten ihre bisherigen gültigen Ziele. Ein bloßer Aufruf der neuen Adresse erstellt
kein Mitarbeiterkonto. Kontorollen bestimmen die verfügbaren Arbeitsbereiche;
Kunden erhalten keinen CRM-Zugang durch eine andere URL.

DNS, HTTPS und die erlaubten Auth-Rücksprünge sind eingerichtet. Bei einem
Adresswechsel erneut anmelden und gegebenenfalls App-Installation/Handy-Push neu
einrichten. Bestehende Konten und Akten werden gemeinsam weiterverwendet. Frühere
Links bleiben kompatibel; ältere Archiv-/Abschluss-E-Mails behalten ihre bisherigen
Ziele. Die vollständigen Zugänge stehen im verlinkten Bedienkapitel.
Der anschließende Einstieg enthält freiwillige Schritte für Ziele/Bilder,
persönliche Angaben und vorhandene Verträge. Alle Schritte sind überspringbar.
Details und Bedienung: [Kundendokumente und Einstieg](LA-HB-CRM-KUNDENAPP-DOKUMENTE-001.md).

## Geschützte Verwaltungsaktionen

Mitarbeiterzugriffe auf Benutzerverwaltung und Kundenexporte setzen zusätzlich zur passenden Rolle eine gültige, entsperrte CRM-Sitzung voraus. Ist der Ruhemodus aktiv, das CRM mit der persönlichen PIN entsperren. Nach zwölf Stunden erneut anmelden. Eine bereits entsperrte Sitzung benötigt keine zusätzliche PIN. Bei einer vorübergehend nicht prüfbaren Sitzung den Vorgang später erneut laden; die Fehlermeldung bestätigt keine erfolgreiche Ausführung. Ein bloßer Tab- oder Fensterwechsel bleibt ohne zusätzliche Sperre.

## Kundenrechte aus der Teamstruktur

Admin und Backoffice können auf alle Kundenakten von Löwen Assurance zugreifen. Führungskräfte erhalten automatisch Lese- und Bearbeitungszugriff auf Kundenakten, reguläre Kunden- und Schadenprozesse sowie zulässige Fallunterlagen ihrer unterstellten VP. Das gilt entlang der zentralen Teamstruktur über mehrere Ebenen; eine einzelne Kundenfreigabe ist nicht erforderlich. Die Zuordnung wird unter **Team → Teamübersicht → Person → Profil & Zuordnung** gepflegt. Der betreuende VP des Kunden wird dadurch nicht ersetzt.

Strukturwechsel und Deaktivierung werden bei der nächsten Abfrage erneut berücksichtigt. Andere Strukturen, übergeordnete Führungskräfte und gleichrangige VP werden nicht automatisch freigegeben. Ausdrücklich beschränkte Einzelvorgänge behalten ihre eigenen Freigaben. Das Recht, Berechtigungen zu verwalten, und der ausschließlich dem Admin vorbehaltene Zugang zum Betriebstagebuch werden durch eine Führungszuordnung nicht übertragen.

Teambezogene QM-Aufgaben können im Arbeitskorb geöffnet und innerhalb der bestehenden Bearbeitungsrechte fortgeführt werden. Verantwortung, endgültiger Qualitätsabschluss und begründeter Entfall bleiben den vorhandenen Admin-/Backoffice-Regeln unterworfen. Die Teamansicht importiert keine Asana-Aufgaben und löst keine Nachrichten aus.

## Aufgabenvertretung bis zur Erledigung

Im Arbeitskorb **Start → Eigene Aufgaben / Team-Aufgaben** steht bei geeigneten Kunden- und QM-Aufgaben **Vertretung**. Die zuständige Führungskraft setzt eine aktive Vertretung innerhalb ihrer eigenen Struktur ein; Admin und Backoffice können den freigegebenen Unternehmensbereich bearbeiten. Die dauerhafte Kundenbetreuung und die ursprüngliche Vorgangsverantwortung bleiben unverändert. Persönliche Onboarding-Abschlüsse werden damit nicht übertragen.

Im Dialog eine berechtigte Person auswählen, die konkret übernommene Aufgabe und den erforderlichen Erledigungszeitpunkt angeben. Abwesenheit, Auslastung oder einen anderen relevanten Grund wählen und aufgabenbezogen erklären, warum der bisher zuständige VP die Arbeit sonst nicht rechtzeitig erledigen kann. Die Fristgefährdung ausdrücklich bestätigen. Medizinische Einzelheiten werden nicht benötigt. **Vertretung einsetzen** speichert die Zuweisung; eine bereits aktive Vertretung verhindert eine zweite parallele Zuweisung.

Die übernommene Arbeit erscheint bei der Vertretung unter **Eigene Aufgaben**, mit **Vertretung für …** und dem erforderlichen Erledigungszeitpunkt. Der ursprüngliche VP kann den Vorgang weiter verfolgen; seine abgegebene Arbeit erscheint unter **Team-Aufgaben**. Die Rückkehr des ursprünglichen VP und das Verstreichen des Erledigungszeitpunkts beenden die Vertretung nicht automatisch.

Eine reine Aufgabenvertretung erhält Zugriff auf den betroffenen Vorgang und darf den übernommenen Prozessschritt mit seinen Unterlagen bearbeiten. Andere Schritte sowie die dauerhaften Kundenzuordnungen werden dadurch nicht zur Bearbeitung freigegeben. Die bestehende persönliche Sitzung und ausdrücklich beschränkte Vorgangsrechte gelten weiter.

Ist die konkret übernommene Arbeit erledigt, im Vertretungsdialog das tatsächliche Ergebnis kurz dokumentieren, die Erledigung bestätigen und **Aufgabe erledigt · Vertretung beenden** wählen. Der tatsächliche Abschluss des übernommenen Prozessschritts beendet die Vertretung ebenfalls automatisch. Beim Kundenprozess bleibt der tatsächliche Bearbeitungsstand erhalten; der bloße Abschluss einer Vertretung erzeugt weder eine Vertragsbestätigung noch einen Beratungsabschluss. Bei QM-Arbeit bleibt die abschließende Wirksamkeitsprüfung Admin und Backoffice vorbehalten. Eine reine Vertretung wird nach ihrem Schrittabschluss zur Aufgabenübersicht zurückgeführt.

Die letzte Zuweisung und ihr Ergebnis bleiben im Dialog sichtbar; bei mehreren Zuweisungen lässt sich die Historie aufklappen. In der Kundenprozessmaske öffnet **Vertretung ansehen** die Einträge auch nach Erledigung. Bis zu 50 vergangene Vertretungen werden angezeigt. Die einsetzende Führungskraft sowie Admin/Backoffice können eine Fehlzuweisung mit dokumentiertem Grund aufheben; das zählt nicht als Aufgabenerledigung.

Bei einer unbestätigten Speicherung **Tatsächlichen Stand neu laden** verwenden. Nicht von einer erfolgreichen Zuweisung ausgehen, solange der Server sie nicht bestätigt hat. Änderungen sind mit Person, Zeitpunkt und geänderten Feldern im Betriebstagebuch nachvollziehbar; Freitextgründe und Ergebnisnotizen werden dort nicht als Rohinhalte kopiert. Der Vertretungsdialog verlangt keine zusätzliche Freigabe des Betriebstagebuchs und versendet keine E-Mail oder Asana-Aufgabe.

## Datensicherung: vereinbarter Wochenlauf, Einrichtung offen

Als vorläufiges Sicherungsziel ist eine externe Festplatte am täglich genutzten
iMac vorgesehen. Einmal pro Woche soll ein verschlüsselter vollständiger Stand
aus Datenbank, tatsächlichen CRM-/App-Dateien und benötigter Systemkonfiguration
entstehen. Erst wenn der neue Stand vollständig erstellt und technisch geprüft
ist, wird der vorherige Sicherungsstand entfernt. Schlägt der neue Lauf fehl,
bleibt der vorherige Stand erhalten. Fehlt die Festplatte oder ist der Rechner
ausgeschaltet, soll die fällige Sicherung nachgeholt werden.

Die Einrichtung auf dem iMac, der erste vollständige Export und der isolierte
Wiederherstellungstest sind noch offen. Die lokale Einrichtung wurde am
16.11.2026 auf Wunsch der Geschäftsführung bis zur späteren Arbeit am iMac
zurückgestellt. Diese Anleitung bestätigt keine laufende
Sicherung. Asana-Originalbestände sind kein automatischer Bestandteil des
CRM-Backups. Im Störungsfall fehlen Änderungen seit dem letzten erfolgreichen
Stand; ältere Wochenstände werden nach erfolgreichem Austausch nicht behalten.
Details und Einrichtungsstand:
[Datensicherung auf dem iMac](planning/LA-QM-DATENSICHERUNG-001.md).

## Abwesenheit, Urlaub und Eingang von Kundenanliegen

**Abwesenheit** steht als direkter Punkt in der seitlichen Navigation. VP melden
ihren eigenen Zeitraum von/bis einschließlich; eine medizinische Begründung ist
nicht erforderlich. Admin und Backoffice können eine aktive Vertriebsperson als
Vertretung auswählen. Überschneidende Zeiträume und selbst abwesende Vertreter
werden bei der Auswahl geprüft. Beginn und Ende richten sich nach deutscher
Ortszeit.

Neue Nachrichten aus der Kunden-App erzeugen einen Eingang für den betreuenden VP.
Während einer bestätigten Abwesenheit gehen sie an die ausgewählte Vertretung.
Bei gemeldeter Abwesenheit ohne bestätigte Vertretung oder ohne nutzbare
Kundenzuordnung übernimmt der Backoffice-Eingang die Zuteilung. Aufgabentypen und
Asana-Projektregeln bleiben die vorhandene Grundlage für operative Zuständigkeiten;
die Abwesenheit verteilt bestehende Asana-Aufgaben nicht um.

Unter **Start → Eigene Aufgaben / Team-Aufgaben** öffnet ein Kundenanliegen seine
Nachricht und den Bearbeitungsstand. Mehrere eingehende Nachrichten bei gleicher
Zuständigkeit werden in einem offenen Anliegen gebündelt; der vollständige
Kundenchat ist erreichbar. Die berechtigte Person kann antworten und danach das
tatsächliche Ergebnis mit **Anliegen erledigt** dokumentieren. Eine Antwort allein
schließt das Anliegen nicht. Die Anzeige wird bei sichtbarer Startseite regelmäßig
aktualisiert.

Nach dem Ende oder der Aufhebung einer Abwesenheit gehen neue Anliegen wieder an
den betreuenden VP. Bereits übernommene Anliegen bleiben bis zur Erledigung bei
der Vertretung. Auch eine Änderung des Vertreters für neue Eingänge nimmt die
bereits zugewiesene Arbeit nicht automatisch weg. Endet das letzte offene Anliegen,
enden die dadurch gewährten zusätzlichen Chatrechte. Diese Rechte erlauben keine
dauerhafte Änderung der Kundenbetreuung oder pauschale Einsicht in fremde
Kundenakten und beschränkte Einzelvorgänge.

Nicht zuordenbare CRM-Eingänge gehören zum Backoffice. Unter **Start → Anliegen
aufnehmen** können Admin und Backoffice einen allgemeinen Eingang aus anderen
Kanälen bewusst erfassen. Über **Zuteilung ändern** wird eine verfügbare Person
und, falls bekannt, ein Kunde zugeordnet. E-Mail-, Telefon- und andere externe
Eingänge werden ohne eigene Schnittstelle nicht automatisch importiert. Alte
Chatverläufe werden nicht rückwirkend als neue Aufgaben eingelesen.

In **Abwesenheit → Art → Urlaubsplanung** können Urlaubszeiträume erfasst werden.
Die Jahresvorgabe beträgt **35 Tage**. Es zählen Montag bis Freitag einschließlich;
Samstage und Sonntage werden nicht gezählt. Für alle VP gilt der Feiertagskalender
**Nordrhein-Westfalen**. Gesetzliche NRW-Feiertage auf Montag bis Freitag werden
nicht als Urlaubstage gezählt; Wochenend-Feiertage werden nicht doppelt abgezogen.
Formularvorschau und gespeicherte Planung zeigen diese Urlaubstage. Zeiträume
über den Jahreswechsel werden auf die jeweiligen Kalenderjahre aufgeteilt.
**Ablauf:** VP speichern ihren Urlaubszeitraum als Planung. Backoffice oder Admin
prüfen den Zeitraum, wählen eine verfügbare Vertretung und speichern die Planung.
Mit hinterlegter Vertretung erscheint **Urlaub genehmigen** bei der Geschäftsführung
unter **Start → Eigene Aufgaben**. Das Backoffice sieht diesen Vorgang anschließend
unter **Team-Aufgaben**. Ohne verfügbare Vertretung bleibt die Vorbereitung beim
Backoffice; der Admin kann sie ebenfalls übernehmen.

**Ausschließlich die Geschäftsführung als Admin** erteilt mit **Urlaub genehmigen**
die finale Genehmigung. Ein normales Speichern, auch durch den Admin, genehmigt
keinen Urlaub. Der Server prüft die aktuelle Rolle, entsperrte Sitzung, unveränderte
Planungsfassung und Verfügbarkeit der Vertretung erneut. Bis zur Genehmigung
verändert die Urlaubsplanung keine Zuteilung neuer Anliegen. Danach gelten im
bestätigten Zeitraum dieselben Vertretungsregeln wie bei anderen Abwesenheiten.

Der Status **Urlaub genehmigt** und das Genehmigungsdatum sind sichtbar; handelnde
Person und Zeitpunkt bleiben gespeichert. Genehmigten Urlaub können VP und
Backoffice weder ändern noch aufheben. Für eine Korrektur hebt der Admin den
Zeitraum ausdrücklich auf und legt eine neue, erneut zu genehmigende Planung an.
Bereits übernommene Anliegen bleiben bis zur Erledigung bei der Vertretung.

**Jahresplanung und Reststand:** Die Jahresvorgabe beträgt 35 Tage. Aus dem
Vorjahr kommen höchstens fünf ungenutzte Tage hinzu; damit beträgt das Budget
höchstens 40 Tage. Unter **Abwesenheit → Urlaubsjahr** stehen Budget, genehmigte
Tage, offene Anträge und noch verplanbare Tage nebeneinander. Genehmigte spätere
Urlaubstage sind reserviert; offene Anträge werden zusätzlich ausgewiesen.
Wochenenden, NRW-Feiertage und Jahreswechsel werden wie beschrieben berücksichtigt.

**Einmaliger Startstand:** Der Admin öffnet **Startstand einmalig bestätigen** und
trägt das Startjahr, den Übertrag (0–5), zusätzliche bereits außerhalb des CRM
genommene Tage und eine kurze Grundlage ein. Bereits im CRM erfasste Zeiten nicht
noch einmal eintragen. Ohne bestätigten Startstand gibt es keinen erfundenen
Restwert; Planungen sind bis höchstens 40 Tage möglich, Genehmigungen bleiben bis
zur Bestätigung gesperrt. Der Start beginnt im aktuellen oder folgenden Jahr.
Spätere Korrekturen betreffen diesen Startstand und benötigen erneut eine Grundlage.
Das Startjahr lässt sich anschließend nicht verschieben.

Ab diesem Startjahr berechnet das CRM jedes Kalenderjahr mit 35 Tagen plus höchstens
fünf verbleibenden Tagen des vorherigen Jahres. Ein zukünftiger Übertrag ist als
**Prognose** gekennzeichnet, solange das Vorjahr läuft. Änderungen werden sofort
neu gerechnet. Das System verhindert, dass eine neue Planung oder Startkorrektur
bereits geplante Folgetage über ihr Budget hebt. Größere Reststände werden nicht
als erledigt ausgeblendet: **Noch X Tage verplanen** zeigt den Bedarf über fünf Tage.
Diese Anzeige ist eine Planungsrechnung; sie bestätigt keine tatsächliche Abwesenheit
außerhalb der im CRM dokumentierten beziehungsweise bestätigten Zeiten.

**Fristen für das Folgejahr:** Ab 1. September erscheinen Hinweise unter **Eigene
Aufgaben / Team-Aufgaben**. Die Jahresplanung wird bis **31. Oktober des Vorjahres**
über **Jahresplanung einreichen** bestätigt. Höchstens fünf Tage dürfen unverplant
bleiben. Änderungen an den Zeiträumen nehmen diese Einreichung zurück; anschließend
erneut einreichen. Die Geschäftsführung genehmigt weiterhin die einzelnen Zeiträume,
ohne zweite Jahresfreigabe. Das Ziel ist der **15. November**, der späteste Termin
ist der **30. November des Vorjahres**. Fehlende Einreichungen und Genehmigungen
bleiben nach Fristablauf als offene beziehungsweise überfällige Arbeit sichtbar;
es gibt keine automatische Genehmigung. Verspätete Bearbeitung bleibt möglich.

Offene Restplanung des laufenden Jahres wird ab September mit Ziel **30. November**
angezeigt, damit verbleibende Zeiten vor Jahresende abgestimmt werden können. Die
Hinweise werden bei jeder CRM-Abfrage anhand des deutschen Datums neu ermittelt,
auch nach längerer Nichtbenutzung. Es handelt sich um **CRM-Hinweise und Aufgaben**;
ein E-Mail- oder Handy-Push-Versand ist damit nicht eingerichtet. VP sehen dabei
nur ihren eigenen Urlaub. Admin und Backoffice sehen und bearbeiten die Planung
anderer VP; eine Führungszuordnung allein erweitert diesen Urlaubsbereich nicht.

Allgemeine Abwesenheit und Urlaub bleiben unterscheidbar; die Art eines gespeicherten
Eintrags lässt sich nicht nachträglich wechseln. Stattdessen den falschen Eintrag
aufheben und neu erfassen.

Geschäftliche Änderungen an Abwesenheiten, Zuteilungen und Erledigungen werden mit
Person, Zeitpunkt und geänderten Feldnamen im Betriebstagebuch erfasst. Hinweise,
Nachrichtentexte und Ergebnisnotizen werden dort nicht als Rohinhalte kopiert.

Der NRW-Kalender berücksichtigt die gesetzlichen Feiertage nach § 2 FTG NRW
einschließlich der beweglichen Feiertage. Grundlage geprüft am 16.11.2026:
[Feiertagsgesetz NRW](https://recht.nrw.de/lrgv/gesetz/01012000-bekanntmachung-der-neufassung-des-gesetzes-ueber-die-sonn-und-feiertage/)
und [amtlicher Landtagskalender 2026](https://www.landtag.nrw.de/portal/WWW/dokumentenarchiv/Dokument/MMI18-161.pdf).
Änderungen der gesetzlichen Feiertagsliste sind bei einer Systemanpassung erneut
zu prüfen. Weihnachten und Jahreswechsel erhalten keine zusätzlichen betrieblichen
Freitage ohne gesonderte Festlegung.


## Automatische Qualitätschecks bei Fristüberschreitungen

Ergänzung vom 19.11.2026: Eine erfasste tatsächliche Frist, die überschritten und noch offen ist, löst einen Qualitätscheck im bestehenden QM-Maßnahmenbereich aus. Die zeitabhängige Erkennung läuft serverseitig jede Minute, auch bei geschlossenem CRM. Bereits überschrittene Fristen werden beim Speichern unmittelbar geprüft. Wird eine Frist erst nach ihrem erfassten Ablauf als gewahrt oder entfallen dokumentiert, wird der vorherige offene Stand ebenfalls zur Klärung erfasst. Das ist noch keine Feststellung eines tatsächlichen Versäumnisses.

Admin und Backoffice sehen denselben offenen Check unter **Start → Eigene Aufgaben** sowie **Qualitätssicherung → Prüfaufträge**. Bei **Tatsächliche Frist → Qualitätscheck öffnen** führt ein direkter Link zum Check. Die operative Bearbeitung des Kundenvorgangs und die Qualitätsprüfung bleiben getrennt. Für die koordinierende Verantwortung wird die aktive Geschäftsführung, ersatzweise ein aktives Backoffice gewählt. Automatische Anlage wird als Systemvorgang gekennzeichnet; sie bestätigt weder eine menschliche Prüfung noch eine Genehmigung.

Je Vorgang gibt es höchstens einen offenen automatischen Fristcheck. Weitere erkannte Fristen werden diesem Check hinzugefügt und das Prüfergebnis wird wieder auf offen gesetzt. Bisherige Klärungsnotizen bleiben erhalten, parallele Bearbeiter müssen den neuen Stand neu laden. Erkannte Fristen mit ihrer ursprünglichen Quelle werden nicht gelöscht. Dieselbe unveränderte Frist wird nach einem bereits abgeschlossenen Check nicht ständig erneut angelegt. Eine tatsächlich andere überschrittene Frist kann nach Abschluss des bisherigen Checks einen neuen Prüfauftrag erzeugen.

Im Check **Ergebnis der Prüfung** auswählen: **Frist tatsächlich versäumt** oder **Kein tatsächliches Fristversäumnis**. Originalunterlagen und Versand-/Eingangsnachweise prüfen, **Kundenfolgen und Bewertung** festhalten und die Klärung beziehungsweise getroffene Maßnahmen dokumentieren. Bei einem tatsächlichen Versäumnis sind zusätzlich Ursache und Maßnahmen erforderlich. **Prüfung abgeschlossen** verlangt ein tatsächliches Prüfdatum und einen Nachweis. Eine bloße Erkennung, ein Linkaufruf oder eine nachträgliche Fristerledigung ersetzt diese Prüfung nicht. Der Abschluss entfernt den Check aus den offenen Aufgaben; unter **Maßnahmen** bleibt er erhalten.

Die operative Frist wird weiterhin im Kundenvorgang gepflegt. Ihr Abhaken, Verschieben oder Entfall schließt einen bereits angelegten Qualitätscheck nicht automatisch. Umgekehrt bearbeitet der Abschluss eines Checks keine operative Frist. Die bestehenden Rollen- und Vorgangsrechte gelten weiter. VP erhalten aus dieser Funktion keine zusätzlichen Prüf- oder Freigaberechte. Die Datenbank protokolliert fachliche Änderungen mit Feldnamen; Quellen und Bewertungsinhalte werden nicht ins Betriebstagebuch kopiert. Der Erkennungslauf selbst erzeugt ohne neuen Geschäftsvorfall keinen Journaleintrag. Es findet kein E-Mail-/Pushversand und keine zusätzliche Asana-Übertragung statt.


## VP-Ausscheiden und Betreuungsübergabe

Unter **Partner-Exit** sehen Admin und Backoffice die offenen und bestätigten Übergaben. **Ausscheiden erfassen** steht ausschließlich Admin zur Verfügung. Tatsächlichen VP, Ausscheidedatum (heute oder Vergangenheit) und eine aktive Person im Backoffice wählen; die angemeldete Geschäftsführung kann die Übergangszeit selbst übernehmen. Die ausdrückliche Bestätigung sperrt sofort den CRM-Zugang und beendet bestehende Authentifizierungssitzungen. Eine gewöhnliche vorübergehende Kontosperre startet diesen Prozess nicht.

Offene Kunden-, Schaden- und Einarbeitungsakten sowie zugeordnete allgemeine QM-Aufgaben wechseln vorläufig zur benannten Person. Offene Anliegen des ausgeschiedenen VP gehen in den Backoffice-Eingang. Neue Kundenanliegen werden während der Übergangszeit ebenfalls dort angenommen. Eigenständig einem anderen VP zugeteilte Anliegen bleiben bestehen. Tatsächliche Fristen, Wiedervorlagen, Dokumente und Bearbeitungsstände werden nicht verändert. Abgeschlossene Vorgänge bleiben historisch unverändert.

Der Zieltermin für die dauerhafte Neuzuordnung ist **sieben Kalendertage nach dem Ausscheiden**. Admin findet **Neuen VP zuordnen** unter Start. Der Zieltermin ist keine automatische Zuordnung: Auch bei Überschreitung arbeitet das Backoffice weiter und die Zuordnung bleibt überfällig sichtbar. In der Kunden-App wird vorläufig **Backoffice Löwen Assurance** mit dem Kontakt der benannten Person angezeigt.

Für die Neuzuordnung Bestand neu laden, aktiven freigegebenen VP auswählen und als Admin ausdrücklich bestätigen. Nur noch relevante Kundenzuordnungen und offene Arbeit werden übertragen; neue automatische Kundenanliegen aus der Übergangszeit werden berücksichtigt. Ein geänderter Bestand erfordert erneute Prüfung. Geschützte Einzelvorgänge benötigen zuvor die vorhandene gezielte Freigabe für den neuen VP über **Berechtigungen**.

Unter **Betreuungszuordnung abgeschlossen** bleiben Bestätigung, Person und übertragene Anzahlen erhalten. Ausgeschiedene VP sind unter **Beendete Einträge** weiterhin auffindbar. Unter Rückgaben & Zugangssperren dokumentieren Admin und Backoffice tatsächliche Rückgaben und externe Sperrungen mit Datum, Notiz und handelnder Person. Schlüssel werden direkt im gemeinsamen Bestand zurückgenommen. Nach Erfassung des Ausscheidens wird der VP per E-Mail über Rückgabepflichten und Zugangssperren informiert; Versandstatus und ein alternativer tatsächlicher Informationsnachweis bleiben im Austritt einsehbar. Die Geschäftsführung bestätigt den Gesamtabschluss erst nach Klärung aller Punkte und der Betreuungszuordnung. Direkt unterstellte Partner wechseln vorläufig zur Geschäftsführung; die endgültige Zuordnung bestätigt Admin im Schritt Kunden & Team übergeben. Anleitung: docs/vp-exit-v148.md. Fachliche Änderungen werden mit Person und Feldmetadaten protokolliert; Notizinhalte werden nicht in das Betriebstagebuch kopiert.


## Kunden-App: Altersvorsorgedepot und Beratungsanfrage

Kunden öffnen **Start → Altersvorsorgedepot** oder **Vermögen → Altersvorsorgedepot**. Vier Angaben führen zur Ergebnisansicht mit Löwen-Favicon, live angepassten Balken und Sparrate. Die feste Vergleichsskala verhindert, dass die Balken bei jeder Sparratenänderung gleich aussehen. Die Förderkarte zeigt **Gesamt**, **Förderung** und den noch individuell zu prüfenden **Steuervorteil**. Keine pauschale Steuerzahl aus einer Einkommensgruppe. Kinderzulagen enden zum angegebenen Modellalter. Die Vertriebsansicht enthält keine langen Erläuterungen oder Kleingedrucktes; die Überschrift lautet Dein mögliches Vermögen. Beratungsannahmen stehen im Formular und in der Fachdokumentation, nicht als zusätzlicher Kundenbereich.

**Zum Depot** sendet mit der Kurzbeschriftung **Kontaktanfrage mit deinen Angaben** direkt das ausgefüllte Textformular an **info@loewenass.de** und legt es als Kundennachricht ab. Name, Telefon, vorhandene Anschrift und Geburtsdatum werden serverseitig aus den Kundendaten übernommen; maßgeblich bleibt die bestätigte Konto-E-Mail. Es gibt keine weitere Kontaktmaske. Der bestehende Kundenanliegen-Prozess übernimmt die Bearbeitung. Kein Depotabschluss. Nach bestätigter SMTP-Annahme öffnet sich in derselben Ergebnisansicht: **Super! Wir werden Dich bald zum Neuen Altersvorsorgedepot kontaktieren!**

Bei unklarem Ausgang **Versandstatus prüfen**. Bestätigte Anfragen werden nicht doppelt versendet. Admin-Vorschau und **/app/avd-vorschau** demonstrieren auch die Nachricht ausdrücklich als Vorschau ohne Speicherung oder Versand. Anleitung, Modellgrenzen und Versandkontrollen: **docs/customer-avd-v144.md**. Tatsächlicher Empfangstest mit Kundenkonto bleibt offen.

## Schlanke Arbeitsmasken und Hilfe

Längere Bedienhinweise und technische Erläuterungen stehen unter **CRM-Einstieg & Hilfe → Bedienhinweise nachschlagen**, mit Suche und Themenbereichen passend zur Rolle. Die Arbeitsmasken verwenden kurze Feldnamen, Zustände und Handlungshinweise. Sicherheitsrelevante Bestätigungen, Einwilligungen, echte Fehlermeldungen und die Bedeutung finanzieller Werte bleiben verständlich erkennbar. Die ausführliche Referenz ist in **docs/LA-HB-BEDIENHINWEISE-001.md** versioniert. Die aktuelle Lernfassung 6 wird nun auch serverseitig unterstützt; frühere Lernnachweise bleiben unverändert.

## Kunden-App: Altersvorsorgerechner und App-Einstieg

Unter **Vermögen → Altersvorsorgerechner** führen Geburtsjahr, Rentenalter, Vorsorgeart und optionales Startkapital zur Ergebnisansicht. Der Sparbetrag ist direkt veränderbar, Grafik und Auszahlung reagieren sofort. **Vorsorge besprechen** öffnet Termin & Kontakt. Die Berechnung nutzt dieselbe Investment-Engine mit zentralen Annahmen und zeigt eine rechnerische Kapitalentnahme bis 85. Details: **docs/retirement-calculator-and-app-v150.md**.

Kunden sehen weiterhin **Start, Budget, Vermögen und Service** fest am unteren Bildschirmrand; weitere Themen öffnen von unten. Interne Konten wie info@loewenass.de öffnen über **/app/login** nun **/app/vorschau** als deutlich gekennzeichnete Ansicht mit Beispieldaten. **CRM öffnen** führt zurück zu **/crm/partner**. Die Vorschau macht aus einem Admin keinen Kunden und speichert keine Kundendaten. Kundenkonten öffnen weiterhin ihre persönliche App.


## VP-Austritt: Rückgabefrist und Eskalation

Im bestehenden Austritt unter **Rückgaben & Zugangssperren → Frist & Versand** den letzten vereinbarten Arbeitstag beziehungsweise Rückgabetermin, Rückgabeort, tatsächlich überlassenes Material, weiterhin erreichbare E-Mailadresse und den Vereinbarungsnachweis bestätigen. Zentrale Schlüssel und Transponder werden automatisch ergänzt. Eine CRM-Regel ersetzt keinen VP-Vertrag oder eine Überlassungsvereinbarung. Ohne ausdrückliche Bestätigung werden keine automatischen Rückgabeerinnerungen aktiviert.

Bei offener Rückgabe: kurze Aufforderung am Folgetag, letzte Erinnerung nach sieben Kalendertagen, E-Mailhinweis und eigene offene Aufgabe für die Geschäftsführung nach vierzehn Kalendertagen. Das ist eine interne Prüffrist, kein automatischer Anwaltsauftrag und keine automatische Feststellung eines Rechtsverstoßes. Die letzte mitgeteilte Rückgabefrist berücksichtigt Wochenenden und Feiertage in NRW.

Admin und Backoffice können eine Fristverlängerung oder einen begründeten Einwand mit Notiz dokumentieren; das stoppt den automatischen Versand. Erst eine bewusst neu bestätigte Vereinbarung aktiviert ihn wieder. Tatsächliche Rückgaben werden weiterhin zentral dokumentiert und vor jedem Versand erneut geprüft. Eine bereits an den Mailserver übergebene Nachricht kann nicht zurückgerufen werden.

Unter **Rückgabevereinbarung & Erinnerungen** steht der bestätigte Versandstatus. Eine Mailserverannahme ist kein Nachweis des rechtlichen Zugangs beim Empfänger. Bei unklarem Versand wird nicht automatisch erneut gesendet. Für Streitfälle den Zugang gesondert sichern. Die Geschäftsführung dokumentiert ihre Prüfung mit Ergebnis und nächster Maßnahme; Rückgaben bleiben unabhängig davon bis zur tatsächlichen Erledigung offen. Handbuchquelle: docs/vp-returns-v151.md.


## Partner-Exit als geführter Vorgang

Der eigene Navigationspunkt **Partner-Exit** ist für Admin und Backoffice sichtbar. **Exit starten** öffnet die Auswahl eines aktiven Partners, das tatsächliche Ausscheidedatum und die vorläufige operative Zuständigkeit. Nur die Geschäftsführung bestätigt den Start mit sofortiger CRM-Sperre und dem bestehenden E-Mailhinweis. Ohne diese Bestätigung entstehen weder ein Austritt noch neue Rückgabeaufforderungen.

Danach einen bestehenden Exit auswählen. Die Schrittfolge zeigt jeweils eine Arbeitsfläche: Austritt erfassen; Rückgabe vereinbaren; Schlüssel & Material; Zugänge sperren; Partner informieren; Kunden & Team übergeben; Exit abschließen. Der Haken entsteht aus den tatsächlich gespeicherten Nachweisen. **Nächster Schritt** wird nach Erledigung freigegeben; andere Schritte können für eine dringende Teilaufgabe direkt geöffnet werden. Es gibt keinen freien Haken zum Umgehen fehlender Nachweise. Frühere Team-Übergabelinks und die Startaufgaben führen auf den neuen Bereich. Die Teamübersicht bleibt mit Liste und Struktur erhalten.

Beim Exit wechseln direkt unterstellte aktive Partner und Onboarding-Personen atomar zur erfassenden aktiven Geschäftsführung. Untergeordnete Teams bleiben innerhalb ihrer bisherigen Teilstruktur. Karrierestufen und abgeschlossene Onboarding-Nachweise bleiben bestehen. In Liste, Struktur und Profil steht **Führung vorläufig**. Die Geschäftsführung erhält die eigene Aufgabe **Teamführung endgültig festlegen**.

Im Schritt **Kunden & Team übergeben** wird die neue Führungskraft für die noch vorläufig zugeordneten Personen ausgewählt und bestätigt; auch die dauerhafte Führung durch die Geschäftsführung ist möglich. Einzelne Personen können Admin bereits zuvor im Team anders zuordnen; sie werden bei der späteren Gruppenbestätigung nicht überschrieben. Backoffice dokumentiert den Exit, die endgültige Teamführung und der Gesamtabschluss bleiben Admin vorbehalten. Kreisförmige oder inzwischen geänderte Zuordnungen werden abgewiesen.

Geschäftliche Änderungen werden mit tatsächlicher Person und Feldnamen im Betriebstagebuch erfasst. Technische Veröffentlichung und Schemaänderungen erzeugen dort keine Einträge. Rollen-PDFs wurden in diesem Schritt nicht neu erzeugt.


## Partner-Exit: Kunden persönlich informieren

Nach der endgültigen Beraterzuordnung öffnet das Backoffice **Partner-Exit → Kunden informieren**. Die Liste enthält ausschließlich Kunden, deren Zuordnung bei diesem Exit tatsächlich geändert wurde. Vorher unabhängig neu zugeordnete Kunden erscheinen dort nicht. Die Information wird als eigene Backoffice-Aufgabe unter Start angezeigt.

Pro Kunde **Kontakt dokumentieren** wählen, tatsächliches Datum ab der aktuellen Beraterzuordnung, Kontaktweg und eine kurze Notiz erfassen. **Persönlich informiert** verlangt eine ausdrückliche Bestätigung. Telefon, persönliches Gespräch, Video oder individuell übermittelte schriftliche Information sind auswählbar. **Kontaktversuch · noch offen** dokumentiert den Versuch und erfüllt den Pflichtpunkt noch nicht. Bei einer Korrektur **Wieder offen** wählen und den Grund festhalten. Es gibt keinen freien Haken für die gesamte Liste.

Wechselt der Ansprechpartner während des offenen Exits erneut, weist die Liste darauf hin; eine frühere Bestätigung genügt dann nicht. Eine veraltete Eingabemaske wird beim Speichern abgewiesen. Bei abgeschlossenen Exits bleibt der damalige Nachweis bestehen, auch wenn sich die Betreuung später unabhängig ändert. Änderungen am abgeschlossenen Nachweis erfordern die erneute Öffnung des Gesamtabschlusses durch Admin.

Der Gesamtabschluss ist erst nach allen erforderlichen persönlichen Kundeninformationen möglich. Die automatische Kontaktkarte in der App ist davon unabhängig. Der erste Kontaktversuch erfolgt spätestens zwei Arbeitstage nach der endgültigen Beraterzuordnung; Montag bis Freitag, ohne gesetzliche Feiertage in NRW. Die konkrete Frist und eine Überschreitung erscheinen je Kunde und im Arbeitskorb. Unter Kunden per E-Mail informieren ausgewählte oder alle noch offenen, tatsächlich betroffenen Kunden prüfen und ausdrücklich senden. Jeder Kunde erhält eine eigene Service-E-Mail mit seinen aktuellen Beraterkontaktdaten. Fehlende E-Mailadressen über den persönlichen Kontaktweg bearbeiten. Der Nachweis entsteht erst nach bestätigter Annahme durch den Mailserver; dies bestätigt weder Lesen noch rechtlichen Zugang. Unklare Ergebnisse nicht blind wiederholen. Diese Servicemail hängt nicht von einer Newsletter-Anmeldung ab. Geschäftliche Änderungen werden mit tatsächlichem Bearbeiter und Feldnamen im Betriebstagebuch erfasst; Rohnotizen werden dort nicht kopiert. Handbuchquelle: docs/partner-exit-customer-information-v153.md.


## Nachrichten & Newsletter

**Admin und Backoffice:** In der seitlichen Navigation **Nachrichten & Newsletter** öffnen. **Nachricht verfassen** → **Alle Vertriebspartner** oder **Kunden mit Newsletter-Anmeldung** wählen. Betreff und Text erfassen. **Entwurf speichern** legt die Nachricht dauerhaft ab, ohne Versand. Ein gespeicherter Entwurf kann von Admin und Backoffice wieder geöffnet und bearbeitet werden. Änderungen an bereits anders gespeicherten Entwürfen werden nicht überschrieben.

**Vorschau & Empfänger** zeigt die tatsächlichen Empfänger. Alle oder einzelne Personen auswählen. Nach geänderter Auswahl **Vorschau aktualisieren** wählen. Nachricht, Adressen und den konkreten Termin prüfen und bestätigen. **Für Montag einplanen** speichert den Versand unveränderlich für den nächsten Kalendermontag um **10:00 Uhr Europe/Berlin**. Bei einer Speicherung an einem Montag ist dies der Montag der Folgewoche. Sommer- und Winterzeit werden berücksichtigt. Kunden- und VP-Newsletter gehen stets über diese Planung; ein direkter Sofortversand ist nicht vorgesehen. E-Mails werden ab 10:00 Uhr in kleinen Gruppen abgearbeitet. Bei technischem Rückstand wird der gespeicherte Auftrag nachgeholt und nicht doppelt angelegt.

Die Übersicht enthält Entwürfe, geplante Nachrichten und zurückgezogene Versände. Unter **Nachricht & Versandstand** stehen Inhalt, Termin und Ergebnis je Empfänger. **Zurückziehen & bearbeiten** stoppt den verbleibenden Auftrag und öffnet den Inhalt für einen neuen Entwurf bzw. eine erneute Versandplanung. **Versand zurückziehen** stoppt ausstehende E-Mails. Bereits übermittelte oder unmittelbar in Übermittlung befindliche E-Mails lassen sich nicht zurückrufen. Die Planung arbeitet serverseitig, auch wenn das CRM geschlossen ist.

Vor jeder einzelnen E-Mail werden Empfängeradresse und aktive Rolle bzw. bestätigte Newsletter-Anmeldung erneut geprüft. Die Empfängerliste wird bei der Planung eingefroren: später neu hinzugekommene Personen werden nicht ungeprüft ergänzt. Jede Person erhält eine eigene E-Mail; andere Adressen werden nicht offengelegt. **Vom Mailserver angenommen** ist ein technischer Versandnachweis. Unklare Annahmen werden nicht automatisch erneut gesendet. Fehlgeschlagene bekannte SMTP-Ablehnungen haben höchstens drei Versuche. Abmeldungen, geänderte Adressen, ausgeschiedene VP oder entzogene Versandbefugnisse stoppen den jeweiligen noch ausstehenden Versand.

**VP:** Unter **Teamnachrichten** stehen die für das eigene Konto geplanten internen Mitteilungen ab ihrem Veröffentlichungstermin. VP können keine Newsletter verfassen oder fremde Empfängerlisten sehen. Eine Kenntnisnahmebestätigung und ein rechtlicher Zustellnachweis werden dadurch nicht erzeugt.

**Kunden:** Die Registrierung enthält eine separate, freiwillige, nicht vorausgewählte Newsletter-Anmeldung. Nach Konto-Bestätigung und erster Anmeldung wird die gesonderte Bestätigungsmail angefordert. Erst der Bestätigungslink aktiviert den Verteiler. Ohne Anmeldung funktioniert das Kundenkonto vollständig. Unter **Konto & Datenschutz → Newsletter** können Kunden die Anmeldung anfordern und jederzeit widerrufen. Jede Newsletter-Mail enthält ebenfalls einen Abmeldelink ohne erforderliche Kontoanmeldung. Die Linkseite verlangt einen bewussten Bestätigungsbutton, damit E-Mail-Sicherheitsprüfungen keine Anmeldung oder Abmeldung durch bloßes Aufrufen auslösen. Keine Öffnungs- oder Klickmessung. Wichtige Servicemitteilungen zum bestehenden Betreuungsverhältnis sind getrennt.

Geschäftliche Änderungen an Nachrichten und Einwilligungen werden im Betriebstagebuch mit tatsächlicher Person und Feldnamen dokumentiert. Nachrichteninhalte und geheime Bestätigungslinks werden dort nicht kopiert. Zeitplanung, Versandtechnik und Veröffentlichungen erzeugen keine technischen Tagebucheinträge. Quellen der Rollenhandbücher und Onlinehilfe aktualisiert; bestehende Rollen-PDFs wurden hier nicht neu erzeugt.


## Kundenkontakt: automatische Übernahme durch den neuen VP

Nach drei neu dokumentierten, tatsächlich erfolglosen Kontaktversuchen von Backoffice oder Admin übernimmt der bereits zugeordnete neue VP automatisch die weitere Kundeninformation. Dafür wird keine zusätzliche Entscheidung oder Eskalationsaufgabe an die Geschäftsführung erzeugt. Nach jedem Versuch entsteht eine Wiedervorlage für den nächsten NRW-Arbeitstag. Die Kundenzuordnung bleibt bestehen; nur die Kontaktaufgabe wechselt. Die Kundeninformation bleibt offen, bis ein tatsächlicher Kontakt bestätigt oder eine Service-E-Mail vom Mailserver angenommen wurde.

Backoffice erfasst unter Partner-Exit → Kunden informieren den Kontaktstand Kontaktversuch · noch offen, tatsächliches Datum, Kontaktweg und kurze Notiz. Die ausdrückliche Bestätigung bezieht sich auf einen neuen, tatsächlich erfolgten Versuch. Dieselbe Übermittlung wird nur einmal gezählt; historische Einträge oder reine Korrekturen werden nicht als zusätzliche Versuche erfunden. Nach Versuch drei erscheint der Auftrag beim aktuellen neuen VP unter Start → Eigene Aufgaben. Der VP öffnet dort direkt den einzelnen Kontaktauftrag, sieht Telefonnummer/E-Mail und dokumentiert seinen nächsten Versuch oder die erfolgte Kundeninformation. Er erhält dadurch keinen Zugriff auf den gesamten Partner-Exit oder fremde Kunden. Berechtigte Führungskräfte behalten ihre bestehenden Strukturrechte.

Die Aufgabe bleibt bis zur tatsächlichen Erledigung beim neuen VP. Ein weiterer erfolgloser Versuch erzeugt eine neue Wiedervorlage; er führt nicht zu einer neuen Adminentscheidung. Nach geänderter Kundenzuordnung verliert der vorherige VP den Zugriff sofort. Admin/BO können den Stand weiterhin einsehen und korrigieren. Die allgemeinen Voraussetzungen für den abschließenden Partner-Exit bleiben erhalten. Ein nicht dokumentierter Kontakt wird nicht automatisch als erfolgt gekennzeichnet.

Geschäftliche Änderungen und Kontaktversuche werden mit tatsächlicher Person und Feldnamen im Betriebstagebuch erfasst; Rohnotizen werden dort nicht kopiert. Rollenhandbuchquellen und Onlinehilfe aktualisiert, Rollen-PDFs hier nicht neu erzeugt.


## Spezialistenübergabe: Annahme dokumentieren

Die tatsächliche Annahme einer Spezialistenübergabe wird direkt im Kundenvorgang mit Annahmedatum und Ansprechpartner dokumentiert. Die Kundenbetreuung bleibt beim bisherigen VP. Der Vermerk überträgt weder den Vorgang noch Zugriffsrechte und verschickt keine Nachricht.

Den betreffenden Beratungs- oder Schadenfall in der Kundenakte öffnen und **Spezialistenübergabe** wählen. Ansprechpartner beim Spezialisten, tatsächliches Annahmedatum und **Rückmeldung bis** eintragen. **Der Spezialist hat die Annahme dieses Falls tatsächlich bestätigt** ankreuzen und **Annahme speichern** wählen. Ein zukünftiges Datum oder ein leeres Pflichtfeld genügt nicht. Anschließend zeigt der Vorgang Ansprechpartner, Datum und die tatsächlich dokumentierende Person. Ohne gespeicherte Bestätigung wird keine Annahme behauptet; nicht genutzte Spezialistenübergaben erzeugen keinen zusätzlichen Pflichtpunkt.

Admin, Backoffice und berechtigte VP/Führungskräfte können den Vermerk im Rahmen ihrer bestehenden vollständigen Vorgangsrechte pflegen. Lesefreigaben bleiben lesend. Eine Vertretung nur für einen einzelnen Prozessschritt berechtigt nicht zum Zugriff auf diesen allgemeinen Übergabevermerk. Bei beendeten Vorgängen bleibt der vorhandene Nachweis lesbar, Änderungen benötigen zuerst die bestehende erneute Öffnung des Vorgangs.

Eine falsche Bestätigung mit **Bestätigung zurücknehmen** und kurzer Begründung korrigieren. Sie erscheint danach als zurückgenommen. Erneutes Bestätigen verlangt wieder die ausdrückliche Bestätigung. Gleichzeitige Änderungen werden durch Versionsprüfung zurückgewiesen; dann den gespeicherten Stand neu laden. Offene Eingaben bleiben durch die bestehende Wechselwarnung geschützt.

Geschäftliche Änderungen werden datenbankseitig im Betriebstagebuch mit tatsächlicher Person und Feldnamen erfasst; Namen, Datumwerte und Rücknahmebegründungen werden dort nicht als Rohwerte kopiert. Der Vorgangsverlauf erhält einen Eintrag zur Dokumentation beziehungsweise Rücknahme. Keine externen Nachrichten oder Spezialistenkonten werden dadurch angelegt. Quellen der Rollenhandbücher und Onlinehilfe aktualisiert; Rollen-PDFs hier nicht neu erzeugt.


### Spezialistenrückmeldung nachverfolgen

Bei der Annahme unter **Rückmeldung bis** ein fallbezogenes Datum wählen. Der VP bleibt zuständig. Unter **Start → Eigene Aufgaben** erscheint die offene Rückmeldung am bestehenden Vorgang; eine frühere interne Wiedervorlage bleibt maßgeblich. Verbindliche Fallfristen werden separat weitergeführt. Bei reiner Schrittvertretung bleibt diese Betreuungsaufgabe beim VP und erscheint dort separat. Sobald die Rückmeldung tatsächlich vorliegt, **Spezialistenübergabe → Rückmeldung erhalten** wählen, **Ergebnis der Rückmeldung** und **Nächster Kundenschritt** kurz eintragen und **Rückmeldung erhalten & speichern** wählen. Der Kundenschritt wird gleichzeitig zur bestehenden nächsten Aktion des Vorgangs. Eine irrtümlich als erhalten markierte Rückmeldung mit **Rückmeldung wieder offen** korrigieren. Erst offene Formulareingaben speichern; diese Statusbuttons ändern keine ungespeicherten Felder. Ein neues Rückmeldedatum eröffnet die Nachverfolgung erneut; eine reine Korrektur des Ansprechpartners bei gleichem Datum erhält den Rückmeldungsstand. Bei alten Annahmen ohne Datum wird keines erfunden; beim nächsten Speichern bewusst ergänzen.


### Ergebnis und nächsten Kundenschritt dokumentieren

Rückmeldung erhalten öffnet im bestehenden Dialog die Felder Ergebnis der Rückmeldung und Nächster Kundenschritt. Beide kurz ausfüllen und Rückmeldung erhalten & speichern wählen. Der Kundenschritt wird gleichzeitig zur bestehenden nächsten Aktion des Vorgangs. Rückmeldung bearbeiten korrigiert Ergebnis und aktuellen Kundenschritt; der ursprüngliche Empfangsnachweis bleibt erhalten. Alte Rückmeldungen ohne Ergebnis lassen sich mit Rückmeldung ergänzen nachtragen. Keine zusätzliche Aufgabe und kein neues Menü. Ein geänderter Vorgang oder Vermerk muss zuerst neu geladen werden; dabei wird kein neuerer Kundenschritt überschrieben. Bei einer Korrektur zeigt das Formular die aktuelle nächste Aktion. Der Nachweis hält den Kundenschritt zum Zeitpunkt der Rückmeldung fest. Spätere allgemeine Aktionsänderungen ändern diesen früheren Nachweis nicht. Bei irrtümlichem Empfang im Rückmeldungsdialog Rückmeldung wieder offen wählen; frühere Ergebnisangaben bleiben dort als bearbeitbare Vorbelegung erhalten und werden nicht mehr als abgeschlossene Rückmeldung angezeigt. Ein neues Rückmeldedatum oder eine erneute Annahme nach Rücknahme verwirft die vorherige Ergebnisvorbelegung. Person und Zeitpunkt der Ergebnisdokumentation werden gespeichert; das Betriebstagebuch enthält Feldnamen statt vertraulicher Rohwerte.


## Auszahlung und persönliche Abrechnungen

Unter Auszahlung steht oben der Monatszeitplan. Ein Auszahlungsbalken öffnet die genaue Bezeichnung. Darunter jeden Monat aufklappen und Abrechnung als Vorschau ansehen oder herunterladen. VP sehen nur ihre persönlichen Abrechnungen; Führungskräfte erhalten dadurch keine Einsicht in die Abrechnungen anderer Personen. Geschäftsführung und Backoffice wählen das Teammitglied aus, laden bis zu 20 Dokumente nacheinander hoch und passen Titel, Monat und Zuordnung an. Unterstützt sind PDF, JPG, PNG, DOCX und XLSX bis 25 MB je Datei.

Zeitplan bearbeiten zeigt die veränderbaren Balken. Balken ziehen, an den Rändern verlängern oder anklicken und genaue Tage, Gesellschaft, Bezeichnung und Farbe ändern. Tastatur: Pfeil links/rechts verschiebt um einen Tag. Zeitraum fügt einen weiteren Balken hinzu. Änderungen mit Speichern bestätigen; Abbrechen verwirft sie. Nur für diesen Monat ist die Vorgabe. Monatlich ab diesem Monat setzt eine neue Serie ab dem gewählten Monat; individuell angepasste andere Monate bleiben erhalten. Vergangene Monate bleiben bei einer später beginnenden Serie unverändert. In kurzen Monaten wird spätestens der letzte Kalendertag verwendet. Gleichzeitige Änderungen verlangen erneutes Laden, damit kein fremder neuer Stand überschrieben wird.

Ein unterbrochener Upload erscheint bei Geschäftsführung und Backoffice als offener Upload. Upload bestätigen gibt ihn erst nach Prüfung der tatsächlich vorhandenen Datei frei; ohne vollständigen Upload bleibt er für den VP unsichtbar. Verwerfen entfernt einen offenen Upload aus der Bearbeitung. Aus Übersicht entfernen archiviert eine bereits fertige Abrechnung, ohne sie als Finanztransaktion zu behandeln. Es wird kein Geld ausgezahlt, keine Provision berechnet und keine Nachricht verschickt.

## Ausbleibende Spezialistenrückmeldung und Abschluss

Unter Spezialistenübergabe → Nachverfolgung lässt sich Keine Rückmeldung mit tatsächlichem Feststellungsdatum, kurzer Notiz und neuer Wiedervorlage dokumentieren. Der Vorgang bleibt offen. Übergabe begründet beenden verlangt einen Grund und beendet nur die Nachverfolgung; die tatsächliche Annahme bleibt erhalten. Ein Kundenvorgang kann mit aktiver Spezialistenübergabe erst geschlossen werden, wenn eine Rückmeldung mit Ergebnis vorliegt oder die Übergabe begründet beendet wurde. Eine bloße Notiz Keine Rückmeldung genügt nicht. Auch alte Empfangsvermerke ohne Ergebnis benötigen vor dem Abschluss ein nachgetragenes tatsächliches Ergebnis. Verlauf zeigt die Notizen mit tatsächlicher Person und bleibt nach Abschluss lesbar. Zum Wiederaufnehmen zunächst den Kundenvorgang regulär öffnen, dann die Übergabe wieder öffnen und eine Wiedervorlage festlegen.


## Adressänderungen ohne doppelte Aufgaben

Adressänderung in der Kundenakte oder über den bestehenden Hinweis in Kundennachrichten öffnen. Asana bleibt der einzige Ort für Aufgabe, Fristen und Bearbeitung. Optional den vorhandenen Asana-Aufgabenlink hinterlegen. Alle betroffenen Gesellschaften per E-Mail informiert bewusst abhaken, tatsächliches Versanddatum eintragen und Speichern wählen. Name und Zeitpunkt der Bestätigung werden automatisch gespeichert. Unter Nachweise optional PDF, PNG, JPG oder EML bis 10 MB hochladen; Vorschau oder Download öffnen. EML wird heruntergeladen. Liegt der Nachweis schon in Asana, genügt der Aufgabenlink. Nachweise bleiben intern und werden nicht in die Kunden-App veröffentlicht. Eine spätere Anschrift braucht eine neue Bestätigung; frühere Stände bleiben im Verlauf lesbar. Falsche Bestätigung mit kurzer Begründung zurücknehmen. Nur Admin und Backoffice mit entsperrter CRM-Sitzung bedienen diese Bestätigung.

Die erste Anschrift wird ohne Änderungsauftrag gespeichert. Bei einer späteren Änderung wird der bestehende interne Stammdatenhinweis verwendet; es entstehen weder eine zweite Aufgabenliste noch automatische E-Mails oder Asana-Aufgaben. Der Versand wird durch den Menschen bestätigt, nicht technisch aus Asana abgeleitet. Nachweise können auch nach der Bestätigung ergänzt werden; ältere bestätigte Dateien werden nicht überschrieben. Bei fehlgeschlagener Speicherung bleiben Eingaben erhalten. Die üblichen Aufbewahrungs- und geprüften Löschabläufe gelten auch für diese internen Nachweise.


## Bankänderung durch das Backoffice

Das Backoffice führt eine Bankänderung im Kundenauftrag bei allen betroffenen Gesellschaften tatsächlich durch und bestätigt erst danach die Durchführung im CRM. Die Bearbeitung wird als Nachbearbeitung in Asana festgehalten. Asana bleibt für Aufgabe, Zuständigkeit und Frist führend. Kunden → Übersicht → Änderungen öffnet Stammdatenänderungen; dort die Bankverbindung wählen, Kundenauftrag und erfolgte Durchführung mit dem gemeinsamen Haken bestätigen, tatsächliches Durchführungsdatum angeben und speichern. Name und Zeitpunkt der handelnden Person werden automatisch erfasst. Der Asana-Link oder PDF-/Screenshot-/EML-Nachweise können optional hinterlegt werden; ein vorhandener Asana-Nachweis wird nicht nochmals hochgeladen. Adress- und Bankänderung verwenden dieselbe Oberfläche, Ablage und Aufbewahrungssteuerung. Eine spätere Änderung benötigt eine eigene aktuelle Bestätigung; ein gleichzeitiger Adress-/Bankwechsel erzeugt nur einen internen Hinweis. Unvollständige oder ungültige Bankdaten können nicht als durchgeführt bestätigt werden. Es gibt keine automatische Bankänderung, E-Mail oder Abbuchung. Interne Bankangaben und Nachweise bleiben Admin und Backoffice vorbehalten.

Der bisherige Button Adressänderung heißt jetzt Änderungen und führt in den gemeinsamen Bereich Stammdatenänderungen. Dort wird der tatsächliche Änderungsstand gewählt. Historische Bestätigungen sind nur lesbar. Reine Banknamen-/Formatkorrekturen ohne geänderte IBAN oder BIC benötigen keine neue Durchführung. Das erstmalige Hinterlegen erzeugt keinen erfundenen Gesellschaftsauftrag. Nach dem Entfernen und erneuten Eingeben einer bereits in Bearbeitung befindlichen Bankverbindung entsteht wieder ein aktueller Stand.


## Automatische Kundenbestätigung bei Stammdatenänderungen

Nach der tatsächlichen Erledigt-Bestätigung einer aktuellen Adress- oder Bankänderung speichert das System automatisch eine kurze Nachricht im bestehenden Kundenchat. Für Adressänderungen lautet sie: Deine Adressänderung wurde an die betroffenen Gesellschaften weitergegeben. Für Bankänderungen: Deine Bankänderung wurde bei den betroffenen Gesellschaften durchgeführt. Die Nachricht enthält weder IBAN/BIC noch Anschrift, interne Notizen, Anhänge oder Asana-Link. Es gilt der bisherige geschützte Kundenchat mit Ungelesen-Anzeige; es gibt keine zusätzliche Nachrichtenliste. Der tatsächliche bestätigende Mitarbeiter ist der Absender. Eine fehlgeschlagene Nachricht verhindert auch die Erledigt-Speicherung, sodass kein irreführender Erfolg erscheint. Notiz- oder Datumskorrekturen erzeugen keine doppelte Nachricht. Wird eine bereits mitgeteilte Bestätigung zurückgenommen, erhält der Kunde einen kurzen Hinweis auf die erneute Prüfung; die spätere tatsächliche Erledigung wird erneut bestätigt. Bestehende alte Bestätigungen werden nicht nachträglich verschickt. Asana bleibt für die Nachbearbeitung führend; es entstehen keine zusätzlichen Aufgaben, E-Mails oder Push-Aufträge.

Der CRM-Hinweis Die Bestätigung steht in den Kundennachrichten der App bereit bestätigt ausschließlich die gespeicherte Nachricht. Er behauptet keine Zustellung oder tatsächliche Kenntnisnahme. Nach bestätigtem Lesen aktualisiert sich der Nachrichten-Zähler unmittelbar aus dem Serverstand.


## Jahresgespräch in Verantwortung des VP

Bei aktiven Beratungen in der laufenden Betreuung steht unter Kunden → Übersicht → Betreuung ein kurzer Hinweis zum jährlichen Jahresgespräch. Der zuständige VP plant und führt es eigenverantwortlich durch. Den Termin und die nächste Aktion kann er über die vorhandene Planung festhalten. Der Hinweis ist keine automatische Fälligkeitsprüfung; es entstehen keine Asana-Aufgabe, E-Mail, Kunden-Nachricht oder zusätzliche Checkliste.


## Kernmaßnahmen im Strategiegespräch

Im Strategiegespräch gelten drei Kernmaßnahmen: Gespräch durchgeführt, Bedarf und Ziele dokumentiert sowie Folgetermin vereinbart. Den dritten Punkt erst bestätigen, wenn der Folgetermin tatsächlich vereinbart ist. Er ersetzt Auftrag und nächste Schritte vereinbart. Neue Vorgänge nutzen die zentrale Vorlage. Bei bestehenden offenen Beratungen wird nur der noch offene dritte Punkt ohne frühere Bestätigung oder begründeten Entfall angepasst; dokumentierte frühere Ergebnisse behalten ihre damalige Bedeutung. Die Änderung fügt kein Formular und keine zusätzliche Aufgabe hinzu.

### Ausarbeitung

Prüfe die benötigten Unterlagen, arbeite das Konzept aus und vereinbare den Termin fürs Konzeptgespräch. „Unterlagen zur Ausarbeitung“ öffnet die Vorlagen der Kategorie 02 in einem eigenen Tab. Über „Termin vereinbaren“ öffnest du Calendly direkt neben der Terminmaßnahme im Strategiegespräch oder in der Ausarbeitung. Bestätige die Maßnahme im CRM, sobald der Termin vereinbart ist.

### Konzeptgespräch und VP-Umsätze

Im Konzeptgespräch bestätigst du „Konzept besprochen“, „Fragen und Verständnis geklärt“ und „Kundenentscheidung und nächste Schritte dokumentiert“. Den Umsatz gibst du in Europunkten oder Absatzeinheiten ein. 1 €P entspricht 28 AE. Mit „Umsatz bestätigen“ speicherst du den Wert und die Geschäftsführung und das Backoffice erhalten eine Meldung unter „Hinweise“.

Unter Team → VP-Umsätze sieht die Geschäftsführung die bestätigten CRM-Umsätze pro Vertriebspartner und fürs ganze Team. Woche oder Monat auswählen und mit Zurück und Weiter den Zeitraum wechseln. Es zählen der zuständige VP und das Datum der ersten positiven Bestätigung. Korrekturen ersetzen den Betrag im ursprünglichen Zeitraum. Die tatsächliche Abrechnung mit Stornos steht im VO-Portal.
