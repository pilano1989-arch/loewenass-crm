"""Render the authoritative 47-point plan plus merged additions, outside the public site."""
import json,html,sys,collections
from pathlib import Path
from reportlab.lib.pagesizes import A4,landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,LongTable,TableStyle,PageBreak,KeepTogether
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib import colors
from loewen_document_style import PALETTE
ROOT=Path(__file__).resolve().parents[1];data=json.loads((ROOT/'docs/planning/LA-QM-UMSETZUNGSPLAN-2026-11-14.json').read_text());out=Path(sys.argv[1]).resolve()
if ROOT in out.parents:raise SystemExit('Reports must remain outside the public site checkout.')
for name,file in [('LA','LA-Sans.ttf'),('LA-Bold','LA-Sans-Bold.ttf')]:pdfmetrics.registerFont(TTFont(name,str(ROOT/'public/advice-fonts'/file)))
face=pdfmetrics.EmbeddedType1Face('/usr/share/fonts/type1/urw-base35/P052-Roman.afm','/usr/share/fonts/X11/Type1/P052-Roman.pfb');pdfmetrics.registerTypeFace(face);pdfmetrics.registerFont(pdfmetrics.Font('LA-Serif',face.name,'WinAnsiEncoding'))
pdfmetrics.registerFontFamily('LA-Serif',normal='LA-Serif',bold='LA-Serif',italic='LA-Serif',boldItalic='LA-Serif')
pdfmetrics.registerFontFamily('LA',normal='LA',bold='LA-Bold',italic='LA',boldItalic='LA-Bold')
W,H=landscape(A4);cw=W-76
style={
 'p':ParagraphStyle('p',fontName='LA',fontSize=9,leading=13,textColor=PALETTE['dark_blue'],spaceAfter=8),
 'small':ParagraphStyle('small',fontName='LA',fontSize=7.5,leading=10.3,textColor=PALETTE['muted']),
 'h':ParagraphStyle('h',fontName='LA-Serif',fontSize=16,leading=20,textColor=PALETTE['blue'],spaceBefore=12,spaceAfter=8),
 'cell':ParagraphStyle('cell',fontName='LA',fontSize=7.4,leading=10.2,textColor=PALETTE['dark_blue']),
 'head':ParagraphStyle('head',fontName='LA-Bold',fontSize=7.5,leading=10,textColor=colors.white)}
def P(t,k='p'):return Paragraph(html.escape(str(t)).replace('\n','<br/>'),style[k])
def table(headers,rows,widths):
 t=LongTable([[P(x,'head') for x in headers]]+[[P(x,'cell') for x in row] for row in rows],colWidths=widths,repeatRows=1,hAlign='LEFT');t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),PALETTE['blue']),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,PALETTE['panel']]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),6),('RIGHTPADDING',(0,0),(-1,-1),6),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5),('LINEBELOW',(0,0),(-1,0),.5,PALETTE['blue'])]));return t
class Numbered(Canvas):
 def __init__(self,*a,**kw):super().__init__(*a,**kw);self.states=[]
 def showPage(self):self.states.append(dict(self.__dict__));self._startPage()
 def save(self):
  n=len(self.states)
  for state in self.states:self.__dict__.update(state);self.footer(n);Canvas.showPage(self)
  Canvas.save(self)
 def footer(self,total):
  self.setStrokeColor(PALETTE['silver']);self.setLineWidth(.5);self.line(38,43,W-46,43);self.setStrokeColor(PALETTE['blue']);self.setLineWidth(1.8);self.line(W-38,43,W-38,84);self.setFillColor(PALETTE['muted']);self.setFont('LA',6.5);self.drawString(38,29,'LA-QM-UMS-001 | V1.2 | 14.11.2026 | Geschäftsführung / Backoffice / Systementwicklung');self.drawRightString(W-38,29,f'Seite {self._pageNumber} von {total}')
def header(c,doc):
 c.saveState();c.setStrokeColor(PALETTE['blue']);c.setLineWidth(1.8);c.line(38,H-20,146,H-20);c.setStrokeColor(PALETTE['silver']);c.line(146,H-20,174,H-20);c.drawImage(str(ROOT/'assets/documents/loewen-assurance-mark.png'),W-64,H-66,width=24,height=28,mask='auto',preserveAspectRatio=True);c.setFillColor(PALETTE['muted']);c.setFont('LA',7);c.drawString(38,H-40,'LÖWEN ASSURANCE · UMSETZUNGSPLAN · INTERN');c.setFillColor(PALETTE['blue']);c.setFont('LA-Serif',24);c.drawString(38,H-76,'Ein gemeinsamer Arbeits- und Abnahmeplan');c.setFont('LA',8);c.setFillColor(PALETTE['muted']);c.drawString(38,H-95,'32 Arbeitspakete · Originalpunkte, Ergänzungen und Abnahmen zusammengeführt');c.restoreState()
body=[P('Verbindliche Grundlage','h'),P(data['scope_note']),P(data['status_note']),P('Reihenfolge: zuerst führende Systeme, Befugnisse und sichere Grundlagen klären. Aktuelle Korrekturen ergänzen diese Arbeit. Danach rollenweise und durchgängig testen; Fehler nachtesten, echte QM-Routinen durchführen und erst dann breiter freigeben.'),P(data['dedup_note']),P('Technisch umgesetzt bedeutet: programmiert und gezielt technisch geprüft; ein vollständiger Geräte-, Anwender- oder Normabnahmetest wird damit nicht behauptet.'),P('Verbindliche Zuordnung','h'),P('Verantwortliche Person: ____________________   Freigegebener Arbeitsstand: ____________________\nStart / nächster Kontrolltermin: ____________________   Freigabe Geschäftsführung: ____________________'),PageBreak()]
groups=collections.OrderedDict()
for i in data['items']:groups.setdefault(i['area'],[]).append(i)
for group,items in groups.items():
 body.append(P(group,'h'))
 rows=[]
 for i in items:
  status=i['status'].replace('Offen / vorhandenen Stand prüfen und vervollständigen','Offen / prüfen')
  rows.append([i['id']+'\n'+i['priority'],i['title'],i['done_when']+'\n\nAbnahme: '+i['acceptance_checks']+'\nQuellen: '+', '.join(i['source_ids']),i['owner_role'],status+('\n'+i['evidence'] if i['evidence'] else '')])
 body.append(table(['Nr. / Prio','Aufgabe','Fertig, wenn … / Umfang','Verantwortliche Rolle','Aktueller Stand'],rows,[34,154,310,110,cw-608]));body.append(Spacer(1,10))
body +=[PageBreak(),P('Übergänge und Kontrollen','h'),P('Die folgende Festlegung ist ein ausformulierter Sollvorschlag für Arbeitspaket P01. Geschäftsführung und Backoffice bestätigen die fachliche Verbindlichkeit; eine noch nicht implementierte Synchronisierung ist damit nicht zugesagt.')]
matrix=[('Kunden-App → CRM','CRM-Kundenbestand / berechtigtes Kundenkonto','Eingang bestätigen, Anliegen eindeutig zuordnen; interne Notizen bleiben intern.'),('CRM → Asana','Freigegebenes Projekt und bestätigte Aufgaben-ID','Personen-/Projektfreigabe, einmalige Übergabe, Regel/Zuständigkeit und Fälligkeit kontrollieren.'),('Asana → CRM / Kunde','Asana für Aufgabenstatus; fachlicher Nachweis für Ergebnis','Erledigt erst mit tatsächlichem Ergebnis abgleichen; Kundenrückmeldung ausdrücklich freigeben.'),('Gesellschaft → Frist / Abschluss','Echtes Schreiben bzw. bestätigte Gesellschaftsquelle','Externe Fallfrist und interne Wiedervorlage unterscheiden; Eingang und Ergebnis belegen.'),('Calendly → Kunden-/Bewerbervorgang','Calendly-Buchung und bestätigter zugehöriger Vorgang','Buchung, Absage, Verschiebung dem richtigen Berater und Schritt zuordnen; manuelle Bestätigung bis Automatik belegt ist.'),('ProvenExpert → QM','Echte Bewertung mit Quellenbezug','Admin erfasst; unter vier Sternen einmaliger Prüfauftrag. Direkte Beschwerden ebenfalls berücksichtigen.'),('Dokumentvorlage → Kundenakte → App','Freigegebene zentrale Version / ausgefüllte fallbezogene Kopie','Prüfsumme und Version erhalten; die feste Dokumentfassung erhalten. Kundensicht nur nach vorgesehener Freigabe.'),('Onboarding → Team / Schlüssel / Material','Zentrale Person, Führungskraft und bestätigte Statusänderung','Keine doppelte Teamstruktur; Eignung, Konto, Übergaben und Rückgaben nachvollziehen.')]
body.append(table(['Übergang','Führende Quelle / Bindung','Kontrolle'],matrix,[150,225,cw-375]))
body +=[PageBreak(),P('Zuordnung der bisherigen Befunde und Prüfthemen','h'),P('52 QM-Gesprächspunkte, zwölf Befunde und 24 Abnahmefälle bleiben nachvollziehbar zugeordnet. Eine Zuordnung ist keine Bestätigung der Erledigung. Die neuen Gesamtabnahmen erweitern die ursprünglichen Prüfungen um Budget, Beraterfoto und Rechenannahmen.','small')]
source_groups=collections.OrderedDict()
for x in data['crosswalk']:
 if x['source_id'].startswith('BEW-T'):continue
 key=tuple(x['plan_ids']);source_groups.setdefault(key,[]).append(x)
body.append(table(['Zugeordnete Arbeit','Quellen / IDs','Zusammengefasste Themen'],[(', '.join(key),', '.join(x['source_id'] for x in vals),'; '.join(x['title'] for x in vals)) for key,vals in source_groups.items()],[90,200,cw-290]))
body.extend([Spacer(1,10),P('Die 24 Abnahmefälle BEW-T01 bis BEW-T24 entsprechen in unveränderter Reihenfolge den Originalpunkten M18 bis M41. Die vollständige Einzelzuordnung bleibt zusätzlich im strukturierten Arbeitsplan erhalten.','small')])
body.extend([PageBreak(),P('Herkunft aller Originalpunkte und Ergänzungen','h'),P('Jeder Ausgangspunkt ist genau einmal einem führenden Paket zugeordnet. Verweise innerhalb von Abnahmen erfordern keine zweite Umsetzung.','small')])
primary=collections.OrderedDict()
for x in data['source_map']:primary.setdefault(x['plan_ids'][0],[]).append(x)
body.append(table(['Arbeitspaket','Original-/Ergänzungsnummern','Bisherige Themen'],[(k,', '.join(x['source_id'] for x in vals),'; '.join(x['title'] for x in vals)) for k,vals in primary.items()],[80,180,cw-260]))
body.extend([Spacer(1,14),P('Quellen und Pflege','h'),P('Original: vom Inhaber bereitgestellter Arbeitsplan mit 47 Punkten (14.11.2026). Ergänzend: Systembewertung vom 12.11.2026; 52 historische QM-Gesprächspunkte; Bewertung und Anforderungen vom 14.11.2026. ISO 9001:2026: https://www.iso.org/standard/9001. Der vollständige aktuelle Normabgleich bleibt als Aufgabe M02 offen.','small'),P('Für jeden Test erfassen: Systemversion, Rolle, Testdatenbezug, Soll, Ist, Ergebnis, Beleg und fachliche Freigabe. Keine reale Kundenlöschung, Bestellung oder Nachricht ausschließlich zu Testzwecken auslösen. Kritische Rechte-, Datenverlust-, Fristen- und Doppelausführungsfehler blockieren die breitere Freigabe.','small')])
out.parent.mkdir(parents=True,exist_ok=True);SimpleDocTemplate(str(out),pagesize=(W,H),rightMargin=38,leftMargin=38,topMargin=H-(H-123),bottomMargin=61,title=data['title'],author='Löwen Assurance').build(body,onFirstPage=header,onLaterPages=header,canvasmaker=Numbered)
print(out)
