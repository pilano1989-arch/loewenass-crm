"""Build role editions outside the checkout. Private access data arrives on stdin only."""
from pathlib import Path
import json, sys, html, os
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.pdfgen import canvas
from loewen_document_style import PALETTE,CONTENT_TOP,header as brand_header,footer as brand_footer

REPO=Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[1]).resolve()
if OUT==REPO or REPO in OUT.parents:raise SystemExit('Handbooks, especially private editions, must be written outside the repository.')
OUT.mkdir(parents=True,exist_ok=True)
private=json.load(sys.stdin)
font_dir=Path(os.environ.get('CODEX_PRIMARY_RUNTIME_ROOT','/opt/codex/runtimes/codex-primary-runtime'))/'dependencies/native/libreoffice-headless/libreoffice/share/fonts/truetype'
if not font_dir.exists():font_dir=Path('/usr/share/fonts/truetype/liberation2')
pdfmetrics.registerFont(TTFont('LA',str(font_dir/'LiberationSans-Regular.ttf')))
pdfmetrics.registerFont(TTFont('LA-Bold',str(font_dir/'LiberationSans-Bold.ttf')))
for name,suffix in [('LA-Serif','Roman'),('LA-Serif-Bold','Bold')]:
 face=pdfmetrics.EmbeddedType1Face('/usr/share/fonts/type1/urw-base35/P052-'+suffix+'.afm','/usr/share/fonts/X11/Type1/P052-'+suffix+'.pfb')
 pdfmetrics.registerTypeFace(face)
 pdfmetrics.registerFont(pdfmetrics.Font(name,face.name,'WinAnsiEncoding'))
pdfmetrics.registerFontFamily('LA-Serif',normal='LA-Serif',bold='LA-Serif-Bold',italic='LA-Serif',boldItalic='LA-Serif-Bold')
pdfmetrics.registerFontFamily('LA',normal='LA',bold='LA-Bold',italic='LA',boldItalic='LA-Bold')
NAVY=PALETTE['navy'];TEAL=PALETTE['teal'];INK=PALETTE['dark_blue'];MUTED=PALETTE['muted'];LINE=PALETTE['panel'];PALE=colors.HexColor('#F5F7F9')
styles={
 'title':ParagraphStyle('title',fontName='LA-Bold',fontSize=23,leading=29,textColor=NAVY,spaceAfter=12),
 'subtitle':ParagraphStyle('subtitle',fontName='LA',fontSize=10,leading=15,textColor=MUTED,spaceAfter=18),
 'h':ParagraphStyle('h',fontName='LA-Serif-Bold',fontSize=11,leading=16,textColor=NAVY,spaceBefore=12,spaceAfter=5),
 'p':ParagraphStyle('p',fontName='LA',fontSize=9.3,leading=14.2,textColor=INK,spaceAfter=8),
 'small':ParagraphStyle('small',fontName='LA',fontSize=8,leading=12,textColor=MUTED,spaceAfter=8),
 'cell':ParagraphStyle('cell',fontName='LA',fontSize=8.3,leading=12,textColor=INK),
 'th':ParagraphStyle('th',fontName='LA-Bold',fontSize=8.3,leading=12,textColor=colors.white),
 'band':ParagraphStyle('band',fontName='LA-Serif-Bold',fontSize=11,leading=14,textColor=NAVY),
}
def P(value,style='p'):return Paragraph(value,styles[style])
def section(title,body):
 band=Table([[P(title,'band')]],colWidths=[519]);band.spaceBefore=5;band.spaceAfter=7
 band.setStyle(TableStyle([('LEFTPADDING',(0,0),(-1,-1),0),('RIGHTPADDING',(0,0),(-1,-1),0),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5)]))
 return [KeepTogether([band,P(body)])]
def table(headers,rows,widths):
 data=[[P(html.escape(str(x)),'th') for x in headers]]+[[P(str(x),'cell') for x in row] for row in rows]
 t=Table(data,colWidths=widths,hAlign='LEFT',repeatRows=1)
 t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),NAVY),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,PALE]),('LINEBELOW',(0,0),(-1,0),.8,TEAL),('LINEBELOW',(0,1),(-1,-1),.35,LINE),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]))
 return t

pages=[]
def page(code,title,subtitle,roles,body):pages.append(dict(code=code,title=title,subtitle=subtitle,roles=roles,body=body))
ALL=['admin','backoffice','advisor'];STAFF=['admin','backoffice']

page('C01','Ein CRM. Drei Rollen.','Bedienstand 04.11.2026 · Administration, Backoffice und Vertrieb',ALL,
 [P('Dieses Bedienhandbuch führt durch die vorhandenen CRM-Arbeitsbereiche mit konkreten Klickfolgen, Eingaben und Ergebniskontrollen. Der Inhaltswegweiser erschließt die rollenbezogenen Kapitel. Die vertrauliche Admin-Ausgabe enthält zusätzlich die vom Inhaber angegebenen Zugangsdaten; die anderen Ausgaben enthalten diese nicht.'),
  *section('So startest du','Interner Einstieg: <b>https://pillig-koeln.de/crm</b>. Mit persönlicher E-Mail-Adresse, bestehendem App-Passwort und persönlicher CRM-PIN anmelden. Beim ersten Einstieg den bisherigen Einstiegscode verwenden und anschließend eine eigene vierstellige PIN festlegen. Der Kundeneinstieg bleibt <b>https://pillig-koeln.de</b>. Eine vorgeschaltete ChatGPT-Anmeldung ist nicht Bestandteil dieses Zugangs.'),
  table(['Rolle','Arbeitsbereich und Grenze'],[
   ('Admin','Gesamtverwaltung, Mitarbeiterkonten und Rollen, Ausnahmen, Qualitätssicherung und Betriebstagebuch.'),
   ('Backoffice','Kundenakten, Unterlagen, Investments, Empfehlungen, geführter Kundenabschluss und Archiv; Qualitätssicherung direkt. Betriebstagebuch und Mitarbeiteränderungen bleiben dem Admin vorbehalten.'),
   ('Vertriebspartner','Zugeteilte Kundennachrichten und Beratungsunterlagen, Portal- und Lernlinks. Keine Kundenlöschung, kein Archiv und keine allgemeine Kunden- oder Fondsverwaltung.'),
  ],[105,414]),
  *section('Neu in dieser Ausgabe','Bestätigtes Löwen-Assurance-Layout mit weißem Hintergrund, blau-silbernen Linien und kleiner Bildmarke oben rechts in allen Rollenhandbüchern; neue dreiseitige Bedürfnispyramide mit 67 Eingabefeldern; Portal- und PDF-Vorschauen mit Download innerhalb der Vorschau; korrigierte Core-Satellite-Grafik. Persönliche PIN, automatischer Ruhemodus nach einer Stunde und zwölfstündige CRM-Sitzung bleiben Teil des Bedienablaufs. Die Selbstauskunft bleibt zurückgestellt.'),
  P('Die angezeigte Rolle und fachliche Zuständigkeit sind maßgeblich. Eine Teamzuordnung erteilt keinen Zugriff auf fremde Kundenakten und erzeugt keine neue Anmeldung.','small')])

page('C02','Portale und Beratung','Navigation: Links',ALL,
 [table(['Gruppe','Inhalt und Verwendung'],[
  ('Portale','Barmenia VO-Portal, Alpha Energie / Profina, Profina Cloud und Cloud Wohlstandskollektiv.'),
  ('Qualifikation','Barmenia Lernwelt für Ausbildung und Weiterbildung.'),
  ('Ausarbeitung &amp; Beratung','Genau ein Wohlstandskollektiv-Linktree sowie die fünf hinterlegten Beratungsunterlagen.'),
 ],[135,384]),
 *section('Vorschau oder eigener Tab','<b>Vorschau</b> zeigt die externe Seite im CRM. Sperrt der Anbieter die Einbettung oder Anmeldung, <b>In neuem Tab öffnen</b> wählen. <b>Öffnen</b> führt direkt in einen separaten Tab; das CRM bleibt geöffnet. Persönliche Portal-Anmeldungen und die Zwei-Faktor-Prüfung des VO-Portals erfolgen beim jeweiligen Anbieter.'),
 table(['Beratungsunterlage','Verwendung'],[
  ('Vertragsbestandsaufnahme','Löwen-Fassung 1.1, drei Seiten, 22 Sparten mit Kundendaten, Bestandsstatus und offenen Punkten. Online ausfüllbar und als interaktive PDF nutzbar.'),
  ('Antragserfassungsbogen','Bereitgestellte Profina-Vorlage mit ergänzten Online-Feldern für Vermittler-, Kunden- und Antragsangaben.'),
  ('Maklerunterlagen komplett','Vollständige 16-seitige DASG-Unterlagen mit unverändertem Wortlaut; Angaben online ergänzbar.'),
  ('Bedürfnispyramide','Neue Löwen-Assurance-Fassung mit drei Seiten: Pyramide, Gesprächslogik und Vergleich von Ersparnissen und Mehrkosten. Alle 67 Vergleichs- und Bilanzfelder online ausfüllbar.'),
  ('Core-Satellite','Vollständiger Technologie-Kreis mit Randabstand; Originalschrift Grandview Display beibehalten. Ansehen, herunterladen und drucken.'),
 ],[175,344]),
 P('Vier Unterlagen sind online ausfüllbar. Die Core-Satellite-Grafik dient als unveränderte Gesprächsübersicht ohne Eingabeformular.','small')])

page('C03','PDFs ausfüllen und sichern','Vorschau, Online-Bearbeitung und Weiterbearbeitung',ALL,
 [*section('1 · Leere Vorlage herunterladen','Unter <b>Links → Ausarbeitung &amp; Beratung → Beratungsunterlagen</b> die Unterlage wählen. <b>Vorschau</b> öffnen und darin <b>PDF herunterladen</b> wählen. Der Download einer leeren oder ausgefüllten Vorlage erfolgt immer aus dieser Vorschau. Separate Blanko-Buttons entfallen. Bei einer Ladefehlermeldung <b>Erneut laden</b> wählen.'),
 *section('2 · Eine Vorlage ansehen','<b>Vorschau</b> zeigt die PDF innerhalb der CRM-Seite. Mit den Pfeilen zwischen den Seiten wechseln und mit Plus oder Minus vergrößern bzw. verkleinern. Die Vorschau dient zur Kontrolle. <b>In neuem Tab öffnen / drucken</b> ist eine gesonderte, bewusste Aktion.'),
 *section('3 · Online ausfüllen','Bei einem der vier Formulare <b>Online ausfüllen</b> öffnen. Über <b>Bereich auswählen</b> oder <b>Nächster Bereich</b> zwischen Kundendaten und den jeweiligen Abschnitten wechseln. Angaben vollständig und sachlich erfassen. Ungeklärte Bestände ausdrücklich offen lassen; fehlende Unterlagen oder vereinbarte Schritte festhalten.'),
 *section('4 · PDF erstellen und herunterladen','<b>Ausgefüllte PDF erstellen</b> wählen. In der Vorschau Kundenzuordnung, Seiten und Werte prüfen; zu lange Inhalte werden gemeldet. <b>PDF herunterladen</b> speichert die ausgefüllte Datei direkt. Ihre Formularfelder bleiben bearbeitbar. Die heruntergeladene Datei öffnen und den Inhalt nochmals prüfen.'),
 *section('5 · Dem Kunden zuordnen','Die geprüfte PDF im passenden Kundenvorgang ablegen oder dem zuständigen Backoffice zur Ablage übergeben. Das Online-Ausfüllen allein legt keine neue Kundenakte an und ändert keine Stammdaten oder Verträge. Änderungen nach einer PDF-Erstellung durch erneutes Erstellen und Herunterladen sichern.'),
 *section('6 · Später weiterarbeiten','In derselben Vorlage <b>Gespeicherte PDF laden</b> wählen und die zuvor ausgefüllte PDF auswählen. Übernommen werden die passenden Formularwerte; ausgegeben wird wieder die aktuelle Vorlage. Ein Scan ohne Formularfelder ist kein bearbeitbarer Zwischenstand.'),
 P('Angaben vor dem Verlassen als PDF sichern. Die Bearbeitung ersetzt weder eine vorgesehene Unterschrift noch die fachliche Prüfung eines Antrags oder Mandats.','small')])

page('C04','Ruhemodus und persönliche PIN','Arbeitsplatz verlassen, ohne sich abzumelden',ALL,
 [*section('1 · Persönliche PIN einrichten','Beim ersten CRM-Einstieg nach der bisherigen Zugangsprüfung eine eigene vierstellige PIN zweimal eingeben. Wird es verlangt, mit dem App-Passwort bestätigen. Ab dann gilt diese persönliche PIN beim CRM-Einstieg und zum Entsperren. Die PIN selbst wird nicht im Handbuch festgehalten.'),
 *section('2 · Den Arbeitsplatz verlassen','Im Kopfbereich <b>Ruhemodus</b> wählen. In geöffneten Formularen steht zusätzlich ein Mondsymbol mit der Bezeichnung <b>Ruhemodus einschalten</b> bereit. Die CRM-Inhalte und offenen Dialoge werden vollständig verdeckt. Weitere geöffnete CRM-Tabs desselben Kontos werden ebenfalls gesperrt. Die Sitzung bleibt angemeldet.'),
 *section('3 · Weiterarbeiten','Die persönliche CRM-PIN eingeben und <b>Ruhemodus beenden</b> wählen. Weitere CRM-Tabs derselben Anmeldung werden nach einer eigenen Sitzungsprüfung ebenfalls entsperrt. Geöffnete Formulare und ihre Eingaben bleiben beim Sperren erhalten. Vor einem Neuladen, Schließen des Browsers oder einer Abmeldung ungesicherte Arbeit wie gewohnt speichern.'),
 *section('4 · PIN vergessen oder ändern','Im Ruhemodus <b>PIN ändern oder vergessen?</b> wählen. Mit dem App-Passwort bestätigen und eine neue vierstellige PIN zweimal eingeben. Am Anmeldebildschirm steht <b>Persönliche PIN vergessen?</b> bereit. Nach fünf falschen PIN-Versuchen ist die PIN-Prüfung für 15 Minuten gesperrt; dadurch erfolgt keine Abmeldung.'),
 *section('5 · Automatisch nach einer Stunde sperren','Ein bloßer Fenster- oder Tabwechsel aktiviert keine Sperre und verlangt keine erneute PIN. Auch ein Neuladen oder Wiederherstellen eines bereits freigegebenen Tabs fordert die PIN nicht erneut an, solange dieselbe Sitzung gültig und entsperrt ist. Nach 60 Minuten ohne Bedienung aktiviert sich der Ruhemodus automatisch. Mausbewegung, Klicks, Tastatur, Scrollen und Touch-Bedienung im CRM zählen als Aktivität. Hintergrundabfragen zählen nicht. Bedienung in einem weiteren CRM-Tab derselben Sitzung wird berücksichtigt. Nach Standby oder Rückkehr in den Tab wird die verstrichene Zeit erneut geprüft.'),
 *section('6 · Zwölf Stunden angemeldet','Die automatische Abmeldung erfolgt zwölf Stunden nach der vollständigen Anmeldung. Die angezeigte Endzeit gilt auch im Ruhemodus. PIN-Entsperren startet die Stunde bis zur nächsten Inaktivitätssperre neu, verlängert aber nicht die zwölfstündige Sitzung. Eine neue vollständige Passwortanmeldung beginnt eine neue Sitzung. <b>Abmelden</b> bleibt jederzeit möglich.'),
 P('Der Ruhemodus verdeckt das CRM im Browser. Er beendet keine Anmeldungen in separat geöffneten Portalen.','small')])

page('C05','Die Vertragsbestandsaufnahme nutzen','LA-FO-BER-002 · Version 1.1 · Drei Seiten, 22 Versicherungssparten',ALL,
 [*section('Kundendaten zuerst','Name bzw. Firma und Rechtsform, Erfassungsstand, Anschrift, Geburts- oder Registerangaben und Kontaktdaten eintragen. Kundennamen und Stand übernimmt die PDF auf die Folgeseiten. Daten aus vorhandenen Unterlagen abgleichen; ungeklärte Angaben offen lassen.'),
 *section('Bestand je Sparte einordnen','Für jede der 22 Sparten <b>Offen</b>, <b>Vorhanden</b>, <b>Kein Vertrag</b> oder <b>Nicht relevant</b> wählen. <b>Offen</b> bedeutet ungeklärt. Ein leeres Feld belegt nicht, dass kein Vertrag besteht. Bei mehreren Verträgen derselben Sparte einen zusätzlichen Bogen oder eine klar zugeordnete Anlage verwenden.'),
 *section('Vertragsangaben übernehmen','Gesellschaft, Vertragsnummer, Beitrag in Euro, Zahlweise, Beginn und Ablauf aus den Policen übernehmen. Beitrag und Zahlweise gemeinsam lesen: Ein Jahresbeitrag ist kein Monatsbeitrag. Für Datumseinträge TT.MM.JJJJ verwenden. Nicht bekannte Vertragsdaten nicht schätzen.'),
 *section('Betreuung gesondert klären','Unter <b>Betreuung / Beratung</b> den Kundenwunsch als <b>Offen</b>, <b>Gewünscht</b> oder <b>Nicht gewünscht</b> festhalten. Ein vorhandener Vertrag bedeutet nicht automatisch einen Betreuungsauftrag. Die Aufnahme ersetzt keine vorgesehenen Mandatsunterlagen oder fachliche Beratungsdokumentation.'),
 *section('Offene Punkte und nächste Schritte','Am Ende fehlende Policen, Rückfragen und vereinbarte Schritte knapp festhalten. Verantwortliche Person und tatsächliche Frist im passenden Kunden- oder Asana-Vorgang vereinbaren. Der Bogen legt keine Aufgaben automatisch an.'),
 *section('Ergebnis prüfen und sichern','Nach dem Ausfüllen alle drei Seiten in der Vorschau prüfen und die PDF herunterladen. Für spätere Ergänzungen <b>Gespeicherte PDF laden</b> verwenden. Die passenden Felder der bisherigen Löwen-Fassung 1.0 bleiben kompatibel; die neue Ausgabe verwendet das aktuelle Layout. Unterschriften werden durch das Ausfüllen nicht ersetzt.')])

page('C06','Die Bedürfnispyramide nutzen','Neue Löwen-Assurance-Fassung · drei Seiten · 67 Eingabefelder',ALL,
 [*section('1 · Mit der Pyramide beginnen','Die erste Seite ordnet Grundlage, Existenz, Vermögen und Zukunft. Ziele, Wünsche und die Lebenssituation gemeinsam besprechen. Die Darstellung ist eine Gesprächshilfe; die tatsächliche Reihenfolge richtet sich nach dem individuellen Bedarf.'),
 *section('2 · Gesprächslogik anwenden','Seite zwei enthält Kernthemen, Prüfaspekte und eine Leitfrage je Stufe. Die passenden Themen besprechen und anhand vorhandener Unterlagen prüfen. Gesprächsnotizen, offene Unterlagen, Zuständigkeit und tatsächliche Frist im vorgesehenen Kundenvorgang festhalten.'),
 *section('3 · Heute und Neu vergleichen','<b>Online ausfüllen</b> öffnen. Zwischen den vier Stufen und <b>Gesamtbilanz</b> wechseln. Seite drei enthält 20 Themen mit jeweils <b>Heute</b>, <b>Neu</b> und <b>Differenz</b>. Alle Beträge auf einen Monat und Euro beziehen. Ein leeres Feld bedeutet ungeklärt; 0 nur bei geklärtem Nullbetrag verwenden.'),
 *section('4 · Differenzen und Bilanz prüfen','Differenz = Neu minus Heute. Ein Minus bedeutet Ersparnis, ein Plus Mehrkosten. Die Differenzen und Stufensalden selbst berechnen und eintragen. Monatssaldo und Jahressaldo nachvollziehbar prüfen. <b>Frei für Zukunftsziele</b> bildet den tatsächlich verfügbaren, gesondert geklärten Spielraum ab. Die Vorlage führt keine automatische Berechnung aus.'),
 *section('5 · PDF sichern und weiterbearbeiten','<b>Ausgefüllte PDF erstellen</b> wählen. Alle drei Seiten sowie Werte und Vorzeichen in der Vorschau prüfen. <b>PDF herunterladen</b> wählen und dem richtigen Kundenvorgang zuordnen. Die Felder bleiben bearbeitbar. Über <b>Gespeicherte PDF laden</b> kann dieselbe neue Formularfassung später weiterbearbeitet werden.'),
 P('Gespeicherte PDFs der früheren Profina-Zweiseitenfassung verwenden andere Felder. Für diese neue Vorlage die Werte fachlich geprüft neu übernehmen. Die Übersicht ersetzt keine erforderliche Beratungsdokumentation.','small')])

page('A01','Dein Admin-Zugang','VERTRAULICH · Nur für den Inhaber · Nicht Bestandteil der Backoffice- und Vertriebsausgabe',['admin'],
 [P('Die folgenden Angaben wurden vom Inhaber für sein bestehendes persönliches Konto bereitgestellt. Das Handbuch dokumentiert sie; es ändert kein Anmeldepasswort.'),
 table(['Zugang','Vom Inhaber hinterlegte Angabe'],[
  ('CRM','https://pillig-koeln.de/crm'),
  ('E-Mail-Adresse',html.escape(private['email'])),
  ('Passwort',html.escape(private['password'])),
  ('Einstiegscode zur Ersteinrichtung',html.escape(private['pin'])),
 ],[155,364]),
 *section('Anmeldung','E-Mail-Adresse und Passwort eingeben. Den bisherigen Einstiegscode nur verwenden, solange für das eigene Konto noch keine persönliche PIN eingerichtet ist. Anschließend eine eigene PIN festlegen und künftig diese verwenden. Eine persönliche PIN wird hier nicht vorgegeben. Nach einem Passwortwechsel ist diese vertrauliche Seite zu aktualisieren.'),
 *section('Wenn der Zugang nicht funktioniert','Schreibweise und verwendete E-Mail-Adresse prüfen. Bei vergessenem Passwort <b>Passwort vergessen?</b> auf der Anmeldeseite nutzen. Der Wiederherstellungsweg gehört zum persönlichen Konto. Ein Anmeldeproblem nicht durch ein zweites Kunden- oder Admin-Konto umgehen.'),
 *section('Weitere geschützte Bereiche','Die Qualitätssicherung öffnet für Admin und Backoffice direkt ohne Freigabe des Betriebstagebuchs. Nur Admins öffnen das Betriebstagebuch: im entsperrten CRM die eigene persönliche CRM-PIN erneut eingeben. Ein separates Journalpasswort gibt es seit Stand 182 nicht mehr. Nach fünf falschen PIN-Eingaben ist die PIN 15 Minuten gesperrt.'),
 P('Diese Ausgabe enthält persönliche Zugangsdaten. Für die Einarbeitung anderer Personen ausschließlich die jeweilige rollenbezogene Ausgabe verwenden.','small')])

page('A02','Mitarbeiter und Freigaben','Administration · Zuständigkeiten bewusst vergeben',['admin'],
 [*section('Mitarbeiterkonto pflegen','Unter <b>Team → Mitarbeiter &amp; Zugänge</b> die richtige Person öffnen. Name, E-Mail, Mobilnummer, Rolle, Aktivstatus und Auswählbarkeit als Berater prüfen. Änderungen an Mitarbeiterkonten werden serverseitig auf die Administration begrenzt. Jede Person verwendet ihr eigenes Konto.'),
 *section('E-Mail oder Rolle ändern','Die neue E-Mail-Adresse erneut eingeben und die vorgesehene Abstimmung bestätigen. Die neue Adresse wird zur Anmeldeadresse; bestehende Sitzungen können dadurch beendet werden. Ein neuer Zugangslink wird nicht allein durch die Änderung versandt. Rollenänderungen nur im benötigten Umfang vornehmen und die tatsächliche Ansicht anschließend prüfen.'),
 *section('Vertretung und Ausscheiden','Vor einem Ausfall oder Ausscheiden offene Kundenfälle, Nachrichten, Unterlagen und Fristen einer zuständigen Person übergeben. Die bisher im Einzelfall abgestimmte Übernahme schriftlich im Vorgang festhalten. Zugangssperre, Zeitpunkt und Bearbeiter dokumentieren. Ein gesperrter Zugang ist noch keine bestätigte Fallübergabe.'),
 *section('Teamfunktionen richtig einordnen','<b>Teamübersicht</b> zeigt tatsächliche Teammitglieder und Bewerber mit dem Status Onboarding. Führungskraft, Stufe und Schlüssel werden bei der Person gepflegt. Zentrale Vorlagen liegen unter Verwaltung → Vorlagen &amp; Prozesse. Ein Teameintrag erstellt keinen Mitarbeiterzugang; Rundnachrichten bleiben ein gesonderter Funktionsbereich.'),
 *section('Freigaben im Unternehmen','Neue Löwen-Vorlagen und geänderte interne Abläufe fachlich freigeben. Bei übergreifenden Unterlagen die zuständige Stelle im Wohlstandskollektiv bzw. bei Profina einbeziehen. Dokument-ID, Version, Datum, Verantwortliche und zentralen Ablageort nachvollziehbar halten.'),
 P('Die Anzeige eines Navigationspunkts allein ersetzt keine serverseitige Berechtigung. Allgemeine Verfügbarkeit von Portalbuttons ist keine Freigabe fremder Kundenakten.','small')])

page('S01','Qualitätssicherung und Journal','Admin und Backoffice · Zusätzliche Freigabe erforderlich',STAFF,
 [*section('Betriebstagebuch öffnen','Den geschützten Bereich <b>Betriebstagebuch</b> öffnen und die bestehende Zusatzfreigabe erteilen. CRM und Kunden-App verwenden dieselben fachlichen Daten und dieselbe Ereignisquelle. Die Anzeige unterscheidet anhand des gespeicherten Kontotyps CRM, Kunden-App sowie System / nicht zugeordnet. Sie rekonstruiert keine nachträgliche technische Herkunft.'),
 *section('Ereignisse eingrenzen','Arbeitsbereich und Fachbereich filtern. Ältere Journalereignisse bei Bedarf nachladen; Suche und Filter beziehen sich auf die geladenen Einträge. Nachrichten- und Dokumentinhalte werden nicht als vollständige Kopie in das Änderungsjournal übernommen. Historische Einträge nicht überschreiben.'),
 *section('Eine Stichprobe selbst durchführen','Eine fachlich ausgewählte Akte prüfen oder bei einem Ereignis <b>Stichprobe dazu erfassen</b> wählen. Der Bezug wird in einen Entwurf übernommen. Die tatsächliche Prüfung führst du selbst durch: Prüfdatum, Vorgang, Umfang, anwendbare Kriterien, Feststellungen und Nachweise erfassen. Es erfolgt keine automatische QM-Stichprobe.'),
 *section('Abweichung und Nachprüfung','Bei einer Abweichung eine konkrete Maßnahme und verantwortliche Person benennen. Aus dem gespeicherten Prüfvermerk <b>Nachprüfung erfassen</b> öffnen, die Wirkung tatsächlich prüfen und einen neuen Nachweis speichern. Der ursprüngliche Vermerk bleibt erhalten; eine Nachprüfung ist kein Überschreiben des ersten Ergebnisses.'),
 *section('Sperren und Kontowechsel','Qualitätssicherung und Journal teilen die Freigabe im Arbeitsspeicher des angemeldeten Kontos. Das Sperren betrifft beide Bereiche. Abmeldung, Kontowechsel und Neuladen verwerfen die Freigabe. Der Button <b>Konto wechseln</b> befindet sich einmal im Kopfbereich.'),
 P('Die Funktionen unterstützen Nachweise. Eine ISO-9001-Zertifizierung und die organisatorische Wirksamkeitsbewertung folgen daraus nicht automatisch.','small')])

page('B01','Kundenakten sauber pflegen','Backoffice · Admin in Vertretung',STAFF,
 [*section('Kunden suchen und zuordnen','In <b>Kundenverwaltung</b> zuerst nach vorhandenen Kunden suchen. Vor Einladungen Name, E-Mail und Zuständigkeit prüfen. Kein zweites Konto anlegen, um ein Loginproblem zu umgehen. Bei einer Einladung setzt der Kunde sein persönliches Passwort über den vorgesehenen Aktivierungsweg selbst.'),
 *section('Stammdaten und Verträge','Richtige Kundenakte öffnen, erforderliche Angaben erfassen und speichern. Danach erneut öffnen und kontrollieren. Verträge mit Gesellschaft, Produkt, Nummer, Status und tatsächlichen Vertragsdaten pflegen. Änderungen wirken im gemeinsamen Datenbestand und damit in der zugehörigen Kunden-App.'),
 *section('Unterlagen richtig ablegen','Die vom Vertrieb ausgefüllte Beratungs-PDF zunächst öffnen und fachlich zuordnen. Vertragsunterlagen zum passenden Vertrag hochladen. Gesprächsunterlagen können bei der passenden Beratungs-/Gesprächsnotiz als PDF hinterlegt werden. Anschließend Dateiname, Lesbarkeit und Zuordnung prüfen. In der Kundensicht befinden sich Vertragsdokumente unter <b>Verträge</b>; ein eigener allgemeiner Dokumentenreiter ist nicht vorgesehen.'),
 *section('Notizen und Mandate','Beratungs-/Gesprächsnotizen sachlich und auf das Erforderliche begrenzt führen. Sie können in das Kunden-Unterlagenpaket eingehen. Keine Zugangsdaten, unnötigen Angaben über Dritte oder wertenden Bemerkungen eintragen. Mandatsstatus und vorgesehene Unterschriften gesondert prüfen; unterzeichnete Ausfertigungen nicht stillschweigend überschreiben.'),
 *section('Abschlusskontrolle','Richtiger Kunde? Richtiger Vertrag oder Gesprächsbezug? Datei vollständig und lesbar? Änderung nach erneutem Öffnen erhalten? Erst nach dieser Kontrolle den Vorgang abschließen. Ein fehlgeschlagener Upload oder eine unbestätigte Änderung ist keine erledigte Aufgabe.'),
 P('Für Vertriebspartner entsteht durch die Beratungsformular-Sammlung keine zusätzliche allgemeine Kundenverwaltungsberechtigung.','small')])

page('B02','Investments, Nachrichten und Empfehlungen','Backoffice und Administration',STAFF,
 [*section('Beiträge und Ziele','In der Kundenakte unter <b>Investments → Beitragsverlauf &amp; Änderungen</b> Betrag, Zahlungsweise und erste betroffene Zahlung prüfen. Ein Betrag von 0 EUR kann eine Beitragspause abbilden. Rückwirkende Abweichungen anhand belastbarer Unterlagen klären. Die Modellrechnung setzt geplante Beiträge als gezahlt voraus; sie ist kein Bankabgleich. Zielbild und Zielbetrag nach dem Speichern erneut öffnen.'),
 *section('Fondsprüfung anfordern','In der Fondsverwaltung den aktuellen Prüfstatus beachten. <b>Fondsprüfung anfordern</b> stellt eine Prüfanforderung; <b>Prüfstatus aktualisieren</b> lädt den aktuellen Stand. Die Prüfung betrifft den abgeschlossenen Vormonat und fehlende frühere Monate. Anforderungen werden beim nächsten stündlichen Lauf übernommen, die Monatsprüfung bleibt zum Monatsersten vorgesehen. Eine Anforderung ist noch keine Kursfreigabe und ein veröffentlichtes Kurspaket noch kein nachgewiesener Import.'),
 *section('Quellen und Darstellung','Anteilsklasse, Bewertungsdatum, Währung und gegebenenfalls Umrechnung prüfen. Bei fehlenden Nachweisen oder technischen Fehlern den angezeigten Grund bearbeiten. Die vier Fondsübersichten und ihre Zeiträume sind keine persönliche Vertragsrendite. Kosten, Währung, Beiträge und Laufzeit können abweichen. Prognosen sind Modellwerte.'),
 *section('Nachrichten beantworten','Unter <b>Kundennachrichten</b> den richtigen Gesprächs- und Kundenbezug prüfen. Ein Systemhinweis ist nicht automatisch eine versandte oder gelesene E-Mail. Fehlenden Mailzugang anhand Adresse, Spamordner und tatsächlichem Versandstatus klären; persönliche Downloadlinks und Codes nicht in allgemeine Notizen kopieren.'),
 *section('Empfehlungen und Prämien','Empfehlungen im vorgesehenen Bereich prüfen. Identität, erforderliche Einwilligung, Dubletten und tatsächlich erfüllte Bedingungen vor einer Statusänderung kontrollieren. Ein abgeschickter Kontakt bedeutet noch keinen bestätigten Neukunden oder eine ausgezahlte Prämie. Maßgeblich sind die aktuell angezeigten Bedingungen.'),
 P('Kundenmails verwenden die Sie-Form. Backoffice-Mails richten sich an „Liebes Backoffice-Team,“; ein Versandstatus ist kein Lese- oder Posteingangsnachweis.','small')])

page('B03','Kundenabschluss vorbereiten','Löschanträge · Unterlagenfreigabe · Zugangsende',STAFF,
 [*section('1 · Wunsch und Umfang klären','Unter <b>Löschanträge</b> den richtigen Vorgang öffnen. Klären, ob der App-Zugang, die Zusammenarbeit oder auch das Maklermandat beendet werden soll. Versicherungs- und Anlageverträge werden dadurch nicht automatisch gekündigt. Auch ein außerhalb der App eingegangener Wunsch ist dem richtigen Vorgang zuzuordnen.'),
 *section('2 · Unterlagen prüfen und freigeben','<b>Unterlagen prüfen &amp; versenden</b> öffnen. Datenübersicht, Gesprächsnotizen, Originaldateien, Vorschau und Empfängeradresse prüfen. Bei fehlenden oder beschädigten Unterlagen keine Freigabe erteilen. Den kundenverständlichen Aufbewahrungstext und den nächsten Prüftermin erfassen. Erst dann die vorgesehenen Bestätigungen und den Versand auslösen.'),
 *section('3 · Zugangsende beauftragen','Die Bestätigung für das automatische Zugangsende setzen und <b>Zugangsende beauftragen</b> wählen. Die 24-Stunden-Frist beginnt im bestehenden Ablauf erst mit der Annahme der Fristmail durch den Versanddienst. Nach Ablauf ist kein erneuter manueller Sperrklick erforderlich. Maßgeblich sind der bestätigte Status und die im Vorgang ausgewiesene Zeit.'),
 *section('4 · Fristen auseinanderhalten','Die Zugangssperre, der Ablauf des Unterlagenlinks und die spätere Aufbewahrungsprüfung sind getrennte Termine. Für das Unterlagenpaket gilt die konkret angezeigte Downloadfrist. Der geschützte Download kann innerhalb dieser Frist auch nach dem Zugangsende genutzt werden. Ein persönlicher Downloadcode ist nicht an andere Personen weiterzugeben.'),
 *section('5 · Abschlussstatus prüfen','Nach dem tatsächlichen Zugangsende steht der eingeschränkte Vorgang unter <b>Gelöschte Kunden</b> bereit. Die aktive Beraterzuordnung und der Beraterzugriff enden. Bei offenem Versand, einer Fehlermeldung oder ausstehender Bestätigung keinen erfolgreichen Abschluss zusagen.'),
 P('Regelzuständig ist das Backoffice, die Administration übernimmt in Vertretung oder bei Ausnahmen. Vertriebspartner leiten den Wunsch weiter und führen keine Kundenlöschung aus.','small')])

page('B04','Archiv und Aufbewahrung','Gelöschte Kunden · Vollständigkeit vor Bestätigung',STAFF,
 [*section('1 · Den vollständigen Ordner herunterladen','Im einzelnen Vorgang <b>Vollständigen Ordner herunterladen</b> wählen. Der Download startet direkt; ein zweiter ZIP-Button ist nicht erforderlich. Im Browser prüfen, ob die Datei vollständig angekommen ist, dann die ZIP öffnen und Datenübersicht sowie Originaldateien auf Lesbarkeit und Vollständigkeit kontrollieren.'),
 *section('2 · Extern ablegen und bestätigen','Im freigegebenen geschützten Unternehmensarchiv speichern. Unter <b>Externer Ablageort</b> eine auffindbare Referenz erfassen. Erst nach tatsächlicher lesbarer Ablage bestätigen. <b>Ablage bestätigen und Kunden löschen</b> stößt die vorgesehene Bereinigung der produktiven Akte an. Bei geänderter Akte, fehlenden Dateien oder technischen Fehlern bleibt der Vorgang offen.'),
 *section('3 · Verbleibende Nachweise beachten','Der bestehende App-Ablauf hält einen eingeschränkten Eintrag sowie geschützte Abschlussnachweise bis zur vorgesehenen Jahresprüfung vor. Die automatische Jahreslöschung setzt die bestätigte Übergabe und das Fehlen einer offenen Löschsperre voraus. Der konkrete Termin steht im Vorgang. Ein technischer Hintergrundlauf ist kein Ersatz für die Klärung offener Sachverhalte.'),
 *section('4 · Externe Aufbewahrung gesondert regeln','Die konfigurierte App-Jahresfrist ist keine pauschale gesetzliche Aufbewahrungsfrist. Für das externe Archiv Zweck, erforderliche Unterlagengruppen, Rechtsgrundlage, Frist, Verantwortliche und nächsten Prüftermin konkret festhalten. Auch Downloads, E-Mails, Papierakten und Sicherungen berücksichtigen. Gesetzliche oder fachlich begründete Abweichungen gesondert klären.'),
 *section('5 · Tatsächliche Durchführung dokumentieren','Eine Aufbewahrungsprüfung erst nach Durchführung abschließen. Offene Sperren mit konkretem Grund und Wiedervorlage führen. Nach einer Wiederherstellung bereits durchgeführte Löschungen berücksichtigen. Eine Abschlussmail zur App bedeutet nicht, dass externe Bestände automatisch gelöscht wurden.'),
 P('Fristen und rechtliche Einordnung sind fallbezogen zu prüfen. Dieser Bedienleitfaden legt keine neue allgemeine Rechts- oder Aufbewahrungsregel fest.','small')])

page('V01','Deine zugeordneten Kunden begleiten','Vertriebspartner · Persönlicher Zugang und klare Übergabe',['admin','advisor'],
 [*section('Persönlich anmelden','Den CRM-Einstieg mit deinem eigenen Mitarbeiterkonto und der vorgesehenen CRM-PIN nutzen. Bei einem Anmeldeproblem den persönlichen Wiederherstellungsweg oder die Administration verwenden. Die vertraulichen Admin-Zugangsdaten gehören nicht zur Vertriebsausgabe.'),
 *section('Nachrichten und Unterlagen','Unter <b>Kundennachrichten</b> ausschließlich die freigegebenen zugeordneten Gespräche bearbeiten. Kundenbezug vor Antworten und Dateiübergaben prüfen. Allgemeine Beratungs-PDFs findest du unter <b>Links → Ausarbeitung &amp; Beratung</b>. Eine Formularvorlage enthält noch keine geprüften Kundendaten.'),
 *section('Aufgaben an das Backoffice übergeben','Vorgang, Kunde, Unterlagen, gewünschte Bearbeitung und tatsächliche Fallfrist eindeutig benennen. Vorhandene Asana-Aufgaben verwenden; projektabhängige automatische Fälligkeiten ersetzen nicht die fachliche Prüfung einer externen Frist. Fehlende Informationen im jeweiligen Vorgang ergänzen und den Bearbeitungsstand nachhalten.'),
 *section('Ausfall und Spezialistenübergabe','Bei Ausfall des Backoffice kann der ursprünglich beauftragende Vertriebspartner die fachliche Vertretung übernehmen. Die tatsächliche Übernahme mit offenen Unterlagen und Fristen festhalten. Wird ein Spezialist hinzugezogen, bleibt der ursprüngliche Vertriebspartner für Kundenbetreuung und Nachverfolgung zuständig, soweit keine andere klare Vereinbarung getroffen wird.'),
 *section('Grenzen der Rolle','Löschwünsche an das Backoffice weiterleiten. Kein Zugriff auf <b>Gelöschte Kunden</b>, keine eigene Kundenlöschung und keine allgemeine Fonds- oder Mitarbeiterverwaltung. Die Teamnachrichten-Demo ist noch kein produktiver Rundnachrichtenkanal.'),
 P('Termine, Zusagen und spätere Änderungen im vorgesehenen Kunden- oder Asana-Vorgang nachvollziehbar festhalten.','small')])

page('V02','Beratungsvorlagen gezielt nutzen','Vertriebspartner · Bestand, Antrag und Mandat',['admin','advisor'],
 [*section('Vertragsbestand aufnehmen','Die neue <b>Vertragsbestandsaufnahme</b> verwenden. Kundendaten und Stand eintragen. Je Sparte Bestand und gewünschten Betreuungsumfang klären; Gesellschaft, Vertragsnummer, Beitrag, Zahlweise, Beginn und Ablauf aus belastbaren Unterlagen übernehmen. Ein leeres Feld bedeutet nicht automatisch „kein Vertrag“. Ungeklärte Bestände offen lassen.'),
 *section('Offene Punkte konkret halten','Fehlende Policen, Nachweise oder Rückfragen im Abschlussfeld festhalten und im Kundenvorgang eine verantwortliche Person sowie eine tatsächliche Frist vereinbaren. Die Bestandsaufnahme allein ist keine automatisch angelegte Asana-Aufgabe und keine vollständige fachliche Beratungsdokumentation.'),
 *section('Antragsdaten übergeben','Den Antragserfassungsbogen passend zum Vorgang ausfüllen. Vermittler, Struktur, Kunde und konkrete Antragsdaten prüfen. Erforderliche Unterschriften und Originalnachweise nach dem vorgesehenen Prozess einholen. Keine Unterschrift oder Zustimmung allein aus dem Ausfüllen der PDF ableiten.'),
 *section('Maklerunterlagen verwenden','Die bereitgestellten DASG-Unterlagen behalten ihren vollständigen Wortlaut und ihre jeweiligen Vertragsparteien. Nur die vorgesehenen Angaben ergänzen. Eine Online-Eingabe ist noch keine digitale Unterzeichnung. Bei einer fachlich erforderlichen anderen Fassung vor Kundeneinsatz Rücksprache mit der zuständigen Stelle halten.'),
 *section('Gespräch unterstützen','Bedürfnispyramide und Core-Satellite-Grafik als Gesprächshilfe verwenden. Daraus entstehen nicht automatisch eine individuelle Empfehlung oder ein Abschluss. Nach dem Gespräch die geprüften Unterlagen im vorgesehenen Kundenprozess ablegen und nächste Schritte nachhalten.'),
 P('Vorqualifikation und Selbstauskunft werden erst nach einer erneuten Prozessentscheidung eingeführt. Die vorläufige Kurzakte und der zugehörige Assistent sind derzeit entfernt.','small')])

page('O01','Arbeitsrhythmus und offene Schritte','Organisatorischer Vorschlag zur fachlichen Einführung · keine automatische Prüfung',ALL,
 [table(['Rhythmus','Aufgabe je Zuständigkeit'],[
  ('An Arbeitstagen','Eigene Nachrichten, offene Fallfristen, fehlende Unterlagen und Fehlermeldungen ansehen. Backoffice zusätzlich Löschanträge und Übergaben prüfen.'),
  ('Monatlich','Fondsprüf- und Importstatus durch Backoffice/Admin prüfen; offene Maßnahmen und wiederkehrende Fehler nachhalten.'),
  ('Quartalsweise','Verantwortliche Person führt die vereinbarte Akten-/Prozessprüfung durch; Feststellungen, Maßnahme, Zuständigkeit und Nachprüfung dokumentieren.'),
  ('Halbjährlich','Vertretung, Berechtigungen, Vorlagen und Schulungsbedarf je Zuständigkeit gemeinsam durchsehen.'),
  ('Jährlich','Gesamtbewertung von Feedback, Fehlern, Prüfungen und Verbesserungen; Ziele und Maßnahmen für den nächsten Zeitraum festlegen.'),
 ],[107,412]),
 *section('Was noch kein produktiver Ablauf ist','Asana bietet nach eigener Einrichtung eine geschützte Live-Abfrage je Backoffice-Bereich. Kundennachrichten werden per bewusstem Button in ein ausgewähltes Projekt übertragen. Die verknüpften Aufgaben können auch im CRM bearbeitet werden. Das VO-Portal öffnet weiterhin nur über einen Link. Die Teamübersicht verwendet tatsächliche CRM-Daten. Der frühere Nachrichten-Prototyp ist kein produktiver Versandweg. Vorqualifikation / Selbstauskunft ist zurückgestellt. Dokumentenlenkung, interne Audits und Managementbewertung sind organisatorisch weiter auszuarbeiten.'),
 *section('Fehler melden','Betroffenen Bereich, konkrete Aktion, Zeitpunkt, Meldungstext und erwartetes Ergebnis nennen. Kundendossiers, Passwörter, Codes und persönliche Downloadlinks nicht in allgemeine Fehlerbeschreibungen kopieren. Den Vorgang bis zur bestätigten Behebung nachhalten.'),
 P('Dokumentenpflege: Verantwortliche Person ____________________  Freigabe ____________________<br/>Gültig ab ____________________  Zentraler Ablageort ____________________','small'),
 P('Fortschreibungsstand: basiert auf der bisherigen App-Anleitung vom 16.10.2026 und dem aktuellen Funktionsstand. Künftige Funktions- und Prozessänderungen zusammen mit dem passenden Rollenhandbuch pflegen.','small')])

from crm_handbook_procedures import extend_handbook
extend_handbook(pages,page,P,section)

class NumberedCanvas(canvas.Canvas):
 def __init__(self,*args,**kwargs):canvas.Canvas.__init__(self,*args,**kwargs);self.states=[]
 def showPage(self):self.states.append(dict(self.__dict__));self._startPage()
 def save(self):
  total=len(self.states)
  for state in self.states:
   self.__dict__.update(state);brand_footer(self,A4,'LA-HB-CRM-001-'+suffix[self.role],'V2.0','04.11.2026',labels[self.role],self._pageNumber,total);canvas.Canvas.showPage(self)
  canvas.Canvas.save(self)

labels={'admin':'ADMIN · VERTRAULICH','backoffice':'BACKOFFICE','advisor':'VERTRIEBSPARTNER'}
suffix={'admin':'A','backoffice':'B','advisor':'V'}
names={'admin':'LoewenAss_CRM_Handbuch_Admin_vertraulich.pdf','backoffice':'LoewenAss_CRM_Handbuch_Backoffice.pdf','advisor':'LoewenAss_CRM_Handbuch_Vertriebspartner.pdf'}
for role in ['admin','backoffice','advisor']:
 selected=[item for item in pages if role in item['roles']]
 # Keep a compact two-column contents list with explicit physical page numbers.
 contents_count=(len(selected)-1+17)//18
 contents=[]
 entries=selected[1:]
 for offset in range(0,len(entries),18):
  rows=[(str(offset+i+2+contents_count),html.escape(item['title'])) for i,item in enumerate(entries[offset:offset+18])]
  contents.append(dict(code='INH',title='Dein Inhaltswegweiser',subtitle=labels[role]+' · direkt zum passenden Bedienablauf',roles=[role],body=[P('Jedes Kapitel nennt den Aufrufweg, die einzelnen Arbeitsschritte und die abschließende Kontrolle.'),table(['Seite','Bedienablauf'],rows,[45,474]),P('Der Rollenbereich begrenzt die verfügbaren Aktionen. Die Teamübersicht und Onboarding nutzen denselben Bestand; noch nicht eingerichtete Anbindungen werden nicht als produktiv beschrieben.','small')]))
 selected=[selected[0],*contents,*selected[1:]]
 story=[]
 for index,item in enumerate(selected):
  if index:story.append(PageBreak())
  story += item['body']
 def decorate(c,doc,current_role=role):
  item=selected[doc.page-1];brand_header(c,A4,item['title'],item['subtitle'],labels[current_role],item['code'])
 def numbered_canvas(*args,**kwargs):
  result=NumberedCanvas(*args,**kwargs);result.role=role;return result
 document=SimpleDocTemplate(str(OUT/names[role]),pagesize=A4,rightMargin=38,leftMargin=38,topMargin=CONTENT_TOP,bottomMargin=59,title='Löwen Assurance · CRM-Handbuch · '+labels[role],author='Löwen Assurance')
 document.build(story,onFirstPage=decorate,onLaterPages=decorate,canvasmaker=numbered_canvas)
 from pypdf import PdfReader
 reader=PdfReader(OUT/names[role]);text='\n'.join(p.extract_text() or '' for p in reader.pages)
 assert len(reader.pages)==len(selected),(role,len(reader.pages),len(selected))
 assert (private['password'] in text)==(role=='admin'),'Credential leakage between editions.'
 assert (private['pin'] in text)==(role=='admin'),'PIN leakage between editions.'
 print(json.dumps({'role':role,'filename':names[role],'pages':len(reader.pages),'credentials_only_in_admin':True}))
