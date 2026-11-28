# Asana im CRM

Stand 15.11.2026. Gilt für Admin, Backoffice und Vertriebspartner.

## Admin: einmalig einrichten

1. **Anbindungen → Asana → Verbindung und Teamfreigabe verwalten** öffnen.
2. Eigenen Asana-Zugriffstoken im verdeckten Feld eingeben und **Asana verbinden** wählen. Der Server prüft das Konto und den vorgesehenen Arbeitsbereich. Der Token wird verschlüsselt gespeichert; die Oberfläche zeigt ihn nicht erneut an. Das geprüfte Konto wird dem angemeldeten Admin zugeordnet.
3. Für jeden weiteren eigenen Vertriebspartner das aktive CRM-Konto auswählen, dessen tatsächliche Asana-E-Mail eingeben und **Zuordnen** wählen. Der Server bestätigt die E-Mail bei Asana und speichert die unveränderliche Nutzer-ID. Gemeinsame Projektmitglieder werden niemals automatisch freigegeben.
4. Die fünf Projektzuordnungen prüfen. Nachträge und Bearbeitungen zeigen zunächst denselben Kundenabschnitt in Nachbearbeitungen. Bewerber-/Mitarbeiterabschnitte bleiben ausgeschlossen. Projekt und optionaler Abschnitt können geändert oder deaktiviert werden; Asana-Zugehörigkeit wird geprüft.
5. Bei Bedarf **Freigabe entziehen** oder **Verbindung trennen**. Ein im CRM deaktiviertes, archiviertes oder nicht mehr intern berechtigtes Konto fällt ebenfalls aus der Nutzerfreigabe.

Der Asana-Zugang der ChatGPT-Verbindung wird nicht als Serverzugang übernommen. Im CRM ist eine eigene, bewusst eingerichtete Verbindung erforderlich. Für den Dauerbetrieb ein gesondertes Integrationskonto mit passenden Asana-Berechtigungen erwägen. Keine Passwörter oder Tokens im Handbuch, in Vorlagen oder in Kundenunterlagen speichern.

## Vorgänge aufrufen

1. Unter **Anbindungen** den Bereich Anträge, Nachträge, Bearbeitungen, Kündigungen oder Schadenfälle wählen.
2. **Vorgänge laden** liest eine Seite direkt aus Asana. **Weiter prüfen** liest weitere Seiten; eine leere Seite bedeutet nicht zwangsläufig, dass im gesamten Projekt keine eigenen Vorgänge liegen.
3. Der Vorgangsname öffnet Asana in einem neuen Tab. Bestehende Regeln, Zuständigkeiten, Fälligkeiten und Nachweise werden weiterhin dort bearbeitet.
4. Nach Änderungen neu laden. Beim Verlassen der Seite wird die angezeigte Asana-Momentaufnahme verworfen. Das beeinflusst weder Anmeldung noch persönlichen Ruhemodus.

## Verbindliche Zugriffslogik

Ein Vorgang muss im ausgewählten freigegebenen Projekt und gegebenenfalls Abschnitt liegen. Zusätzlich muss entweder sein Ersteller oder sein aktueller Bearbeiter eine ausdrücklich zugeordnete aktive Vertriebsperson oder der Admin sein. Die bloße Zuweisung an ein Backoffice-Konto reicht nicht: Ein gemeinsames Backoffice könnte auch Vorgänge anderer Unternehmen bearbeiten. Eine fremd erstellte Aufgabe, die einem freigegebenen eigenen Mitarbeiter zugeteilt ist, erfüllt diese bewusste ODER-Regel. Eine Erwähnung, eine E-Mail-Domain oder gemeinsame Projektmitgliedschaft reicht nicht.

Admin und Backoffice sehen den freigegebenen Teambestand. Vertriebspartner sehen ausschließlich den Teil, den sie selbst erstellt haben oder der ihnen zugeteilt ist. Kunden können diese Verbindung nicht aufrufen. Fehlende oder widersprüchliche Freigaben führen zur Ablehnung, nicht zu einer ungefilterten Anzeige.

Es gibt keinen dauerhaften Aufgabenimport und keinen Browser-Zwischenspeicher. Von ausgeschlossenen Kandidaten werden nur die zur Zugriffsentscheidung notwendigen IDs abgefragt, keine Titel, Beschreibungen oder Anhänge. Auch beim Laden der Details werden die Bereichs- und Personenbedingungen erneut geprüft. Entzug einer CRM-Freigabe während der Abfrage verwirft das Ergebnis.

## Kundenanliegen aus der Kunden-App übertragen

1. **Kundennachrichten** öffnen und an einer Nachricht des Kunden **Asana-Aufgabe** wählen. Interne Nachrichten können nicht als Kundenanliegen übertragen werden.
2. Die Vorschau der ausgewählten Nachricht und den Kundenbezug prüfen. Kurzen Aufgabentitel vergeben und ein freigegebenes **Zielprojekt** wählen. Nur ausdrücklich konfigurierte Projekte sind auswählbar. Fehlt eine vertriebliche Zuordnung aus der Kundenakte, eine aktive Vertriebsperson wählen.
3. **In Asana übertragen** anklicken. Nur diese Nachricht und ihr Kundenbezug werden gesendet. Es werden keine weiteren Chatnachrichten oder Dokumente beigefügt. Der CRM-Kundenbezug wird serverseitig gelesen; ein geänderter Kundenname im Browser kann den Bezug nicht ersetzen.
4. Die bestehende Asana-Regel mit passendem Auslöser, etwa Aufnahme in das Projekt, setzt dort Zuständigkeit und Fälligkeit. Das CRM setzt beide beim Anlegen nicht vorab und ruft keine beliebige Regel direkt auf. Die Regelausführung kann verzögert erfolgen; tatsächliches Ergebnis in der Aufgabe prüfen.
5. Eine Nachricht wird nur einmal übertragen. Wiederholtes Klicken und parallele Klicks legen keine zweite Aufgabe an. Bei fehlender technischer Bestätigung zuerst den Status neu laden und Asana prüfen. Eine vorhandene Aufgaben-ID kann nachgetragen werden; der Server bestätigt die Verknüpfung nur bei passendem Projekt, Ersteller und eindeutiger CRM-Referenz. Falls tatsächlich keine Aufgabe existiert, muss der Admin den unbestätigten Vorgang klären. Eine automatische Wiederholung ist ausgeschlossen.

Die Aufgabe wird vom zentralen Verbindungskonto erstellt. Ihre bestätigte Herkunft aus einem berechtigten Kundenanliegen wird zusätzlich gespeichert. Damit kann der zugeordnete, ausdrücklich freigegebene Vertriebspartner seine so übertragene Aufgabe weiterhin im CRM sehen, wenn Asana sie dem Backoffice zuteilt. Diese Ausnahme gilt ausschließlich für serverseitig bestätigte eigene Übertragungen und erlaubt keine Übernahme beliebiger fremder Asana-Aufgaben. Geänderte Kundenberechtigungen werden erneut geprüft.

## Asana-Aufgabe im CRM bearbeiten

1. In der verknüpften Kundennachricht die Aufgabe öffnen oder unter **Anbindungen → Asana** hinter einer Aufgabe **Bearbeiten** wählen.
2. Titel, Beschreibung, Fälligkeitsdatum und **In Asana erledigt** bei Bedarf ändern. Die aktuelle Asana-Zuständigkeit wird angezeigt. Fälligkeiten mit Uhrzeit werden direkt in Asana bearbeitet.
3. **In Asana speichern** wählen. Nur tatsächlich geänderte Felder werden übertragen. Ist die Aufgabe inzwischen geändert worden, neu laden und die gewünschte Änderung erneut prüfen. Asana bietet hier keine gemeinsame Datenbanktransaktion mit dem CRM; zeitgleiche Änderungen an denselben Feldern sollten vermieden werden.
4. Bei unterbrochener Speicherung die Aufgabe neu laden und den tatsächlichen Stand prüfen. Eine unbestätigte Speicherung wird nicht automatisch wiederholt. **Neu laden** verwirft die nicht gespeicherten Eingaben.

Jede Detailabfrage und Speicherung prüft aktive Person, entsperrte Sitzung, Projekt, Nutzerfreigabe und gegebenenfalls die Berechtigung auf die Kundenakte erneut. Reiner Lesezugriff auf einen Kunden erlaubt keine Übertragung oder Änderung seiner verknüpften Aufgabe. Keine internen Asana-Kommentare oder Anhänge werden in der Kunden-App veröffentlicht. Ein Blankodownload erzeugt keine Asana-Aufgabe. **In Asana erledigt** sendet keine automatische Abschlussnachricht an den Kunden und ersetzt keine fachliche Versichererbestätigung.

## Bearbeitung abhaken und Vorgang abschließen

Das Backoffice kontrolliert die eigene Bearbeitung und hakt die Aufgabe mit **In Asana erledigt** ab. Ergebnis und erforderliche Nachweise, etwa Versandbeleg oder Screenshot, bleiben im Asana-Vorgang. Dabei muss der Nachweis zum tatsächlichen Auftrag passen: Ein Versandbeleg bestätigt den Versand; eine noch ausstehende Versichererentscheidung bleibt als offener nächster Schritt nachvollziehbar.

Der betreuende VP kann die freigegebene verknüpfte Aufgabe jederzeit öffnen, den Stand einsehen oder beim Backoffice nachfragen. Er entscheidet über den endgültigen Abschluss des zugehörigen Kundenprozesses und dokumentiert ihn über die vorhandenen Maßnahmen und **Schritt speichern**. Offene Rückfragen oder fehlende Rückmeldungen bleiben als nächste Aktion mit Wiedervorlage bestehen. Beim Abschluss des einzelnen Auftrags läuft die allgemeine Kundenbetreuung weiter.

**In Asana erledigt** verändert den Abschlussstatus des CRM-Kundenprozesses nicht und versendet keine automatische Abschlussmeldung an den Kunden. Die Kundenrückmeldung erfolgt bewusst durch die betreuende Person mit dem tatsächlich bestätigten Stand. Es gibt keine zusätzliche Freigabemaske für jede Backoffice-Aufgabe. Die Regel legt die Arbeitsverantwortung fest; sie führt keine neue technische Rollen- oder PIN-Sperre ein.

## Standardformulare für die laufende Betreuung

Unter **Links → Ausarbeitung & Beratung** und in der Dokumentenlenkung erscheinen vier zentrale Unterlagen: Beitragserhöhung, Beitragsreduzierung, Einmalzahlung und Kapitalentnahme. Kategorie **04 – Laufende Betreuung**, Dokumentenart **FO**, aktuelles Löwen-Assurance-Layout. Die zentrale Fassung für Alex enthält **loewen-assurance@pro-fina.de**, Vermittlernummer **0173/3708** und keine Webseite. Eine Kontaktänderung in diesen Formularen ändert keine Anmeldeadresse.

Die Dateien Version 1.2 besitzen ausfüllbare PDF-Felder und enthalten keinen internen Bearbeitungsvermerk. Bearbeitung, Weiterleitung und Nachweise werden im CRM/Asana geführt. Der Admin prüft die jeweilige Fassung über die bestehende Dokumentenlenkung. Eine Freigabe für frühere PDF-Bytes gilt nicht automatisch für eine geänderte Fassung. Originale Versichererformulare und zusätzliche Nachweise können je nach Vertrag erforderlich sein. Aufträge unterschreiben lassen, in der berechtigten Kundenakte ablegen und die tatsächliche Versichererbestätigung im Bearbeitungsvorgang nachhalten.

## Persönliche Dokumente im Onboarding

1. **Team → Onboarding → Einarbeitungsakte → Tag 4 · Basis-Systeme & Termine** öffnen. Im Abschnitt **Persönliche Beraterformulare** verwalten Admin und Backoffice die Zuordnung.
2. Geschäftliche E-Mailadresse und eigene Vermittlernummer des neuen Vertriebspartners eintragen. Die Nummer bleibt bei neuen Personen zunächst leer. Das richtige aktive CRM-Konto auswählen; Anmeldeadresse und geschäftliche Formularadresse dürfen unterschiedlich sein.
3. Person, E-Mailadresse, Nummer und Kontozuordnung gemeinsam prüfen, die Bestätigung setzen und **Geprüfte Angaben speichern** wählen. Vorschauen zeigen die gespeicherten Angaben. Eine reine Vorschau erledigt den Punkt noch nicht.
4. **Alle vier Formulare erstellen & ZIP laden** wählen. Der Server erstellt alle vier Formulare mit denselben geprüften Angaben. Das ZIP enthält die vier weiter ausfüllbaren PDFs sowie einen Dokumentenstand mit Versionen und Prüfsummen. Die ursprünglichen zentralen Vorlagen werden nicht überschrieben.
5. Nach erfolgreicher Erstellung stehen dem ausdrücklich zugeordneten Vertriebspartner unter **Links → Ausarbeitung & Beratung** automatisch seine eigenen Fassungen für Vorschau, Onlinebearbeitung und Download zur Verfügung. Ein eigener Upload jedes Formulars oder Versand einer E-Mail ist nicht erforderlich. Ohne gültige persönliche Zuordnung werden diese vier Formulare für Vertriebspartner gesperrt; es gibt keinen Rückgriff auf Alex’ Nummer. Die übrigen Beratungsunterlagen bleiben wie bisher verfügbar.
6. Tag 4 lässt sich erst nach geprüften Angaben, aktivem CRM-Konto und Erstellung aller vier Formulare abschließen. Ohne Konto kann der Satz bereits vorbereitet werden; die Aufgabe bleibt offen. Änderungen an E-Mailadresse, Nummer oder Zuordnung heben den Erstellungsnachweis auf und öffnen einen bereits erledigten Tag 4 wieder. Den Satz danach neu erstellen. Bei Änderung der Kontaktadresse der Einarbeitungsakte die Zuordnung erneut prüfen.

Gespeichert werden die bestätigte Zuordnung und der Erstellungsnachweis, nicht vier dauerhaft duplizierte Vorlagendateien. Beim Abruf wird die persönliche Fassung aus der jeweils zugänglichen zentralen Vorlage erzeugt; die normale Dokumentenlenkung bleibt maßgeblich. Ein bereits heruntergeladenes PDF wird nach einer Änderung nicht nachträglich verändert. Bisher abgeschlossene historische Einarbeitungen werden durch die Einführung nicht nachträglich als neu geprüft gekennzeichnet.

## Nachvollziehbarkeit

Änderungen an Personenfreigaben, Projektzuordnungen und Kundenanliegen-Verknüpfungen werden mit handelnder Person und geänderten Feldern im Betriebstagebuch erfasst. Bestätigte Aufgabenänderungen sowie unbestätigte Änderungsversuche werden ausdrücklich unterschiedlich gekennzeichnet. Rohinhalte der Kundennachricht, Asana-Beschreibungen und Tokens werden nicht ins Journal kopiert. Technische Verbindungszustände, Übertragungsschlüssel und Systemveröffentlichungen werden dort nicht eingetragen. Asana-Lesezugriffe erzeugen keine fiktiven QM-Prüfungen.
