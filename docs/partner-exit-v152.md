# Löwen Assurance · Partner-Exit

Bestätigt am 20.11.2026: P06-D04, vorläufige Teamführung durch die Geschäftsführung. Der eigene Navigationspunkt heißt nach letzter Vorgabe **Partner-Exit** und ist nur für Admin und Backoffice verfügbar.

## Ablauf

Exit starten → aktiven Partner auswählen → tatsächliches Ausscheidedatum und vorläufige operative Zuständigkeit bestimmen → sofortige Zugangssperre, Übernahme und bestehenden Partnerhinweis ausdrücklich bestätigen. Ausschließlich Admin beginnt einen tatsächlichen Austritt. Eine gewöhnliche Kontosperre startet keinen Partner-Exit.

Bestehenden Partner-Exit auswählen. Die Ansicht öffnet den nächsten offenen beziehungsweise aus der Startaufgabe angeforderten Schritt. Jede Arbeitsfläche enthält nur die zugehörigen Maßnahmen und Dokumentation:

1. Austritt erfassen: tatsächlicher Exit, unmittelbare CRM-Sperre und vorläufige Verantwortlichkeiten.
2. Rückgabe vereinbaren: Datum, Ort, Materialliste, erreichbare Mailadresse und Vereinbarungsnachweis. Bestehende Erinnerungsregeln P06-D03 gelten weiter.
3. Schlüssel & Material: tatsächliche Rückgaben im zentralen Bestand und im Austrittsnachweis dokumentieren; begründeter Entfall möglich.
4. Zugänge sperren: tatsächliche externe Sperrungen mit Datum und Nachweis, zusätzliche Systeme bei Bedarf ergänzen.
5. Partner informieren: bestätigten bestehenden Mailversand prüfen oder tatsächlich erfolgte alternative Kommunikation dokumentieren.
6. Kunden & Team übergeben: Kundenbestand und offene Vorgänge durch Admin endgültig zuordnen; vorläufig übernommene Partner einer bestätigten Führungskraft zuweisen.
7. Kunden informieren: persönliche Information durch Backoffice pro tatsächlich übergebenem Kunden mit Datum, Kontaktweg und Notiz dokumentieren; erfolglose Versuche bleiben offen.
8. Exit abschließen: nur Admin, nach Klärung aller Pflichten und endgültiger Kunden- und Teamzuordnung.

Erledigt-Haken werden aus den bestätigten Daten abgeleitet. Nächster Schritt ist nach Erledigung verfügbar; andere Schritte sind für dringende Teilaufgaben direkt anwählbar. Kein freier Haken ersetzt tatsächliche Nachweise. Bei späterer Änderung eines Nachweises passt sich der Schrittstatus an. Frühere Team-Übergabelinks führen zum neuen Bereich, Liste und Struktur der Teamübersicht bleiben erhalten.

## Vorläufige Teamführung

Beim ausdrücklichen Exit wechseln nur direkt unterstellte aktive Partner und Onboarding-Personen zur erfassenden aktiven Geschäftsführung. Indirekte Teams bleiben unter ihren bisherigen Führungskräften. Karrierestufen und abgeschlossene Onboarding-Nachweise bleiben erhalten. Die Übernahme erfolgt in derselben Datenbanktransaktion wie der Austritt; ein Fehler lässt keine teilweise gesperrte oder übergebene Struktur zurück.

Liste, Struktur und Profil zeigen Führung vorläufig. Admin erhält eine eigene Aufgabe Teamführung endgültig festlegen. Im Schritt Kunden & Team übergeben eine aktive Führungskraft wählen und die angezeigten Personen bestätigen. Admin kann auch seine eigene dauerhafte Führung bestätigen. Einzelne bereits unabhängig neu zugeordnete Personen werden von einer späteren Gruppenbestätigung nicht erneut erfasst. Veraltete Vorschauen, Selbstzuordnung und Kreise werden abgewiesen. Vorläufige Zuordnung darf nur Admin endgültig ändern; Backoffice sieht und dokumentiert den übrigen Exit.

Die Kunden-Neuzuordnung bleibt separat: möglichst sieben Kalendertage nach Ausscheiden, bis zur ausdrücklichen Bestätigung operative Bearbeitung durch das benannte Backoffice. Die bestehenden Erinnerungsmails, Rückgabefristen und Regeln für Einwände/Verlängerung wurden nicht ersetzt. Dieser Schritt aktiviert keine neue Kundenbenachrichtigung.

## Rechte und Geschäftsjournal

Keine neue frei zugängliche Geschäftstabelle. Vorläufige Zuordnung wird in den bestehenden Team-/Onboardingdaten markiert und mit dem bestehenden Austritt verknüpft. Menschliche Änderungen an allen drei Tabellen sind durch den vorhandenen Geschäftsdaten-Trigger mit tatsächlichem Actor und Feldnamen abgedeckt. Keine Rohnotizen oder Mailtexte im Journal, keine Release-/DDL-Einträge.

Öffentliche Team-/Übergabe-APIs bleiben SECURITY INVOKER. Private Umsetzung prüft aktive Rolle, aktuelle CRM-Sitzung und persönliche PIN. Neue Übernahmehelfer sind nicht direkt durch App-Rollen ausführbar. Vollständiger Exit-Abschluss bleibt bei offener vorläufiger Teamführung gesperrt.

## Technische Abnahme

51 gezielte neue und bestehende Tests ohne ausgelassene Prüfungen bestanden. Enthalten: direkte/indirekte Struktur, noch nicht verknüpftes Onboarding, atomare Übernahme, endgültige Eigenführung, unabhängig neu zugeordnete Personen, veraltete Vorschauen, Kreisvermeidung, Rollen/PIN, Auditmetadaten, sieben Schrittstatus, getrennte Arbeitsflächen sowie bisherige Kundenübergabe, Rückgaben, Erinnerungen und Lernstand. TypeScript, Handbuchsyntax und Diff-Prüfung bestanden.

Native Migration 20261120163517 aktiv. Schutztrigger und Geschäftsjournalabdeckung aller drei bestehenden Geschäftstabellen bestätigt; öffentliche APIs weiterhin invoker, kein Anon-Aufruf, keine exposed Übernahmehelfer. Sicherheitsbefunde unverändert und Health ohne Befund. Null produktive Austritte beziehungsweise vorläufige Zuordnungen bei Schemaabnahme. Keine produktiven Partner/Kunden verändert, keine echten Mails versendet. Praktische Browser-/Rollenabnahme bleibt offen. Handbuchquellen und Online-Hilfe angepasst; Rollen-PDFs nicht neu erzeugt.

Veröffentlicht als Website-Version 151 am 20.11.2026, Quellstand 3ebe6b0d6911a65e070b1795eee1abb62d32bff0. Native Veröffentlichung appgdep_6b00775ddc288191b7c73705e0385afd erfolgreich, Runtime-Revision 2 erhalten. Produktionsbuild erfolgreich. Keine tatsächliche Admin-/Backoffice-Browseranmeldung oder produktive Exit-Abnahme ausgeführt.

Ergänzung P06-D05: Die Kundeninformation ist der siebte Schritt vor dem Gesamtabschluss; acht Schritte insgesamt. Details und Abnahme unter docs/partner-exit-customer-information-v153.md.
