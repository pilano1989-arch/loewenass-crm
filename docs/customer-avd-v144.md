# Altersvorsorgedepot: Kundenrechner und Beratungsanfrage

Stand 20.11.2026. Dieser Bereich ergänzt die Kunden-App; vorhandene Investments, Fondsstände, Vertragsrechner und Budget-Plus-Freigaben bleiben erhalten.

## Bedienung

Kunden öffnen die Kachel **Altersvorsorgedepot** auf Start oder **Vermögen → Altersvorsorgedepot**. Vier kurze Angaben: Geburtsjahr, berufliche Situation, Einkommensgruppe und zu berücksichtigende Kinder. Kinder erhalten ein Geburtsjahr und ein voraussichtliches Ende der Kinderzulage (18, bei entsprechender Voraussetzung 25). Die individuelle Berechtigung wird erst in der Beratung bestätigt.

Danach zeigt die Seite das modellhafte Vermögen zum Rentenalter mit Balkenverlauf und Löwen-Favicon oben rechts. Sparbetrag über Regler oder Zahleneingabe ändern: Zahl, Förderung, Balkenhöhen und Endmarkierung reagieren unmittelbar. Die Vergleichsskala bleibt pro Berechnungsmodell auf dem Ergebnis für 570 Euro Monatsbeitrag; sie wird beim Ziehen nicht neu auf den gerade gewählten Beitrag normiert. Eine kurze Übergangsanimation begleitet die Änderung; reduzierte Bewegung wird respektiert.

Die Förderkarte zeigt **Gesamt**, **Förderung** und **Steuervorteil**. Die Zahl unter Gesamt umfasst die Zulagen des ersten Modelljahres und ein Pluszeichen für einen möglichen, noch nicht berechneten zusätzlichen Steuervorteil. Dieser steht kurz als **Individuell zu prüfen** dabei. Die grobe Einkommensgruppe rechtfertigt keine genaue Steuerzahl. Die Beratungsdetails und deren Eingabefelder erscheinen nicht mehr in der Kundenoberfläche; die zentralen Modellvorgaben gelten weiter und stehen im versendeten Formular.

**Zum Depot** sendet direkt, ohne neue Kontaktmaske oder weiteres Eingabefenster. Die kurze Beschriftung **Kontaktanfrage mit deinen Angaben** kennzeichnet die Aktion. Der Versand erfolgt weiter an **info@loewenass.de** mit CRM-Ablage. Der Server lädt Namen und Telefon aus den bereits gespeicherten Kundenstammdaten, ersatzweise aus dem Kundenprofil; die bestätigte Konto-E-Mail bleibt maßgeblich. Hinterlegte Anschrift und Geburtsdatum werden ebenfalls übernommen, soweit vorhanden. Fehlende optionale Daten blockieren den Wunsch nicht. Kontaktwerte aus dem Browser werden ignoriert. Die gespeicherte Anfrage hält den Bestätigungsweg „Zum Depot · Bestandskundendaten“ fest. Es wird kein Vertrag abgeschlossen und kein Depot eröffnet.

Nach bestätigter SMTP-Annahme klappt in derselben Ansicht nur die Nachricht auf: **Super! Wir werden Dich bald zum Neuen Altersvorsorgedepot kontaktieren!** Die Berechnung bleibt im Hintergrund erhalten. Die SMTP-Annahme ist ein Versandnachweis, kein Nachweis für Posteingang oder Lesen. Weitere Klicks zeigen die Bestätigung erneut, ohne eine zweite E-Mail zu senden.

Die öffentliche **/app/avd-vorschau** und die Admin-Vorschau verwenden dieselbe Oberfläche mit Beispieldaten. Dort keine echten Kundendaten eintragen. **Zum Depot** demonstriert ausschließlich die ausdrücklich als Vorschau gekennzeichnete Nachricht; keine Speicherung, keine Kontoabfrage und kein E-Mailversand.

### Schlanke Vertriebsansicht

Die zusätzlichen Erklärungstexte unter Geburtsjahr, Einkommen und Kinderwahl sind entfernt. Auch der längere Absatz zur Förderkarte sowie der Footer mit „Keine Garantie“, Abweichungshinweis, Rendite und Kosten werden in dieser Ansicht nicht mehr angezeigt. Die Ergebnisansicht verwendet **Dein mögliches Vermögen** und **Dein Ergebnis**, ohne den Begriff Modellrechnung. Die Förderkarte behält die drei Wertebereiche und **Individuell zu prüfen** für den nicht errechneten Steuervorteil. Der Button **Zum Depot** trägt nur die kurze Beschriftung **Kontaktanfrage mit deinen Angaben**. Fachliche Annahmen und Modellgrenzen stehen weiter in der internen Anleitung und dem versendeten Formular. Vorschaukennzeichnung und echte Fehler-/Versandzustände bleiben sichtbar.

## Berechnung

Ein zentraler Regelbaustein wird von bestehender Vertragsansicht und neuem Rechner gemeinsam genutzt. Die bisherigen Vertragsformeln bleiben unverändert. Modellbeginn frühestens 2027, danach aktuelles Kalenderjahr. Das Alter wird aus dem Geburtsjahr vereinfacht; Rentenalter 65–70, nach dem Alter bei Modellbeginn. Sparbetrag 10–570 Euro monatlich; maximal 6.840 Euro Eigenbeitrag im Jahr.

Grundzulage bei angenommen unmittelbarer Berechtigung und mindestens 120 Euro Eigenbeitrag: 50 Prozent auf die ersten 360 Euro, 25 Prozent auf weitere 1.440 Euro; maximal 540 Euro im Jahr. Kinderzulage ein Euro je Euro Eigenbeitrag, maximal 300 Euro je zugeordnetem Kind. Sie endet im Modell im eingegebenen Altersjahr. Bei ungeklärter beruflicher Situation wird zunächst ohne Zulagen gerechnet. Berufseinsteigerbonus und zusätzliche individuelle Steuererstattung sind nicht eingerechnet. Die Einkommensgruppe wird für das Gespräch übermittelt und erzeugt keine fingierte Steuerberechnung.

Die gemeinsamen Modellvorgaben liefern 6 Prozent Bruttorendite, 0,77 Prozent laufende Kosten und 2 Prozent Inflation. Für das Altersvorsorgedepot wird in der Ansparphase keine laufende Ertragsteuer berechnet. Monatliche Einzahlungen am Monatsende und jährliche Zulagen am Jahresende; keine automatische Wiederanlage einer Steuererstattung. Die Sparrate bleibt nominal konstant. Andere Szenarien sind keine statistische Sicherheitsspanne. Kaufkraft wird separat ausgewiesen.

Die modellhafte Entnahme teilt das Kapital auf die Monate bis 85 auf, ohne weitere Rendite in dieser Phase. Ein separat ausgewiesener Modellsteuersatz (Vorgabe 30 Prozent, in der Kundenoberfläche nicht editierbar) belastet die Auszahlung. Das ist keine lebenslange Rente und keine individuelle Steuerberechnung. Alle Ergebnisse sind unverbindlich.

Primäre Grundlagen, geprüft am 20.11.2026:

- [BMF: Fragen und Antworten zur Reform](https://www.bundesfinanzministerium.de/Content/DE/FAQ/reform-der-privaten-altersvorsorge.html)
- [Bundesregierung: Reform der privaten Altersvorsorge](https://www.bundesregierung.de/breg-de/aktuelles/reform-private-altersvorsorge-2400072)
- [Deutsche Rentenversicherung: Altersvorsorge-Reformgesetz](https://www.deutsche-rentenversicherung.de/DRV/DE/Rente/Moeglichkeiten-der-Altersvorsorge/Altervorsorgereformgesetz)
- [Verkündetes Altersvorsorgereformgesetz, BGBl. I 2026 Nr. 156](https://recht.bund.de/bgbl/1/2026/156/VO.html)

## Versand, Aufbewahrung und Kontrollen

Worker-Route und separate Edge Function prüfen Kundentoken, aktuelle aktive Kundenrolle und bestätigte E-Mailadresse. Der Server berechnet das Ergebnis selbst und übernimmt weder Empfängeradresse, Ergebnis noch Kontaktdaten vom Browser. Die Stammdatenabfrage ist auf den bestätigten Kunden und benötigte Kontaktfelder begrenzt; keine Bank- oder Ausweisdaten werden dafür geladen. Ausschließlich die feste Adresse info@loewenass.de wird angeschrieben. Die E-Mail enthält das ausgefüllte Anfrageformular als lesbaren Text mit Kontakt, Beruf, Einkommensgruppe, Kindern, Sparbetrag, Rechenannahmen, Ergebnis und Übermittlungsbestätigung. Eine PDF-Anlage ist nicht Bestandteil dieses Versands.

Das Formular wird unveränderlich unter einer Anfragenummer gespeichert und einmal als Kundennachricht abgelegt. Der bestehende Eingangsrouting-Prozess übernimmt die Nachricht als Kundenanliegen; der zuständige VP beziehungsweise dessen bestätigte Vertretung oder der Backoffice-Eingang bearbeitet sie. Es werden keine Asana-Tests oder automatischen Depotabschlüsse ausgelöst.

Die vorhandene SMTP-Ausgangsverwaltung verhindert doppelten Versand nach wiederholten Klicks oder verlorenen Antworten. Nur eindeutig abgelehnte Versuche dürfen begrenzt wiederholt werden. Bei unklarem Versandausgang zunächst **Versandstatus prüfen**; keine Erfolgsmeldung ohne bestätigte SMTP-Annahme. Der Browser merkt sich nur die Anfragenummer im Sitzungsspeicher, keine Finanz- oder Kontaktdaten. Bei Wiederaufnahme lädt die authentifizierte Statusabfrage die eigenen eingefrorenen Recheneingaben zurück, ohne Name, Telefon oder Anschrift auszugeben. Gespeicherte Anfragen werden nicht mit neuen Eingaben überschrieben. Höchstens drei neue Anfragen pro Kunde in 24 Stunden; Statusabfragen und Wiederaufnahme verwenden denselben Vorgang.

Die neue private Geschäftstabelle hat RLS, keinen direkten Kundenzugriff und eine nur serverseitig aufrufbare API. Der automatische Geschäftstrigger protokolliert die bestätigte Kundenidentität und geänderte Feldnamen, ohne Formularinhalt und Finanzwerte ins Betriebstagebuch zu kopieren. Die Anfrage hängt am Kunden; die endgültige Kundenlöschung entfernt sie über den Fremdschlüssel. SMTP-Zustände bleiben technische Versandnachweise.

Technische Tests verwenden synthetische Daten und simulierte Mailzustellung. Keine echten Kundenanfragen oder Test-E-Mails an die Geschäftsführung wurden dafür versendet. Der praktische Empfangstest mit einem tatsächlichen Kundenkonto bleibt separat offen. Handbuchquellen und Online-Einweisung werden ergänzt; bestehende Rollen-PDFs werden in diesem Änderungsschritt nicht neu erzeugt.


## Veröffentlichungsnachweis

Website-Version 146 ist am 20.11.2026 erfolgreich veröffentlicht (Runtime-Revision 2). Quellstand 6613ca8ab784e482a4f2698ac028bafd0a36d6d4; Versanddienst avd-enquiry Version 2, Paketprüfung 6e4af7e6ccec0550cb97a63532de02132a926b84d073dcd371178a0d3bdfae4a. Alle sieben ausgerollten Dienstdateien wurden zurückgelesen und stimmen exakt mit dem geprüften Paket überein. Die vorhandene Migration 20261120131726 bleibt unverändert; keine neue Datenbankmigration war erforderlich.

38 gezielte technische Prüfungen einschließlich der vorhandenen Vertrags-, Budget-, App- und SMTP-Regressionen bestanden; TypeScript und Produktionsbuild ebenfalls erfolgreich. Die veröffentlichte Vorschau wurde mit synthetischen Daten interaktiv geprüft: vier Fragen, Favicon, drei Förderbegriffe, Sparratenwechsel per Regler und Zahleneingabe sowie Zum Depot ohne Kontaktmaske. Bei 150 Euro betrug die letzte Balkenhöhe 40,44 SVG-Einheiten, bei 570 Euro 128 und bei 10 Euro 3,10; die Skala blieb unverändert. CSS-Übergang 180 ms, Endmarkierung folgt dem Balken. Die Vorschau zeigte beim direkten Klick die exakt gewünschte Nachricht samt ausdrücklicher Kennzeichnung, dass nichts versendet wurde. Keine produktiven Testanfragen oder tatsächlichen Test-E-Mails; tatsächlicher Empfangstest und physischer Smartphone-Test bleiben offen.

Die gekürzte Vertriebsfassung ist als Website-Version 147 veröffentlicht (20.11.2026, Runtime-Revision 2). Beide bestehenden Oberflächentests und Produktionsbuild erfolgreich. Die veröffentlichte Vorschau wurde über alle vier Fragen bis zum Ergebnis durchlaufen: ohne lange Erläuterungen, ohne Begriff Modellrechnung und ohne Garantie-/Abweichungsfooter; Favicon, Zahlen, Förderung, Regler und Zum Depot sichtbar. Der bestehende Versanddienst Version 2 enthält weiterhin die vollständige Berechnung und Annahmen im Formular. Kein tatsächlicher E-Mailversand für diese reine Textänderung getestet.
