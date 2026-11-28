"""Four original, interactive Löwen Assurance customer request forms."""
from pathlib import Path
import sys
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.pdfmetrics import EmbeddedType1Face,Font
from reportlab.lib import colors
sys.path.insert(0,str(Path(__file__).parent))
from loewen_document_style import PALETTE as C,STANDARD,REPO,footer

OUT=Path('/workspace/scratch/9af6b0979d41/output/pdf/standardformulare');OUT.mkdir(parents=True,exist_ok=True)
for n,f in [('LA','LiberationSans-Regular.ttf'),('LA-Bold','LiberationSans-Bold.ttf')]:
 pdfmetrics.registerFont(TTFont(n,'/usr/share/fonts/truetype/liberation/'+f))
for n,f in [('LA-Serif','P052-Roman'),('LA-Serif-Bold','P052-Bold')]:
 face=EmbeddedType1Face('/usr/share/fonts/type1/urw-base35/'+f+'.afm','/usr/share/fonts/X11/Type1/'+f+'.pfb');pdfmetrics.registerTypeFace(face);pdfmetrics.registerFont(Font(n,face.name,'WinAnsiEncoding'))
pdfmetrics.registerFontFamily('LA',normal='LA',bold='LA-Bold',italic='LA',boldItalic='LA-Bold')
W,H=A4;L=38;R=W-38;FULL=R-L

def text(c,x,y,s,size=9,font='LA',color=None):
 c.setFont(font,size);c.setFillColor(color or C['dark_blue']);c.drawString(x,y,s)
def para(c,y,s,size=8.2,width=FULL):
 words=s.split();line='';lines=[]
 for word in words:
  if pdfmetrics.stringWidth(line+' '+word,'LA',size)>width:lines.append(line);line=word
  else:line=(line+' '+word).strip()
 if line:lines.append(line)
 for line in lines:text(c,L,y,line,size);y-=11
 return y
def section(c,y,num,title):
 text(c,L,y,num+'  '+title,11,'LA-Bold',C['blue']);c.setStrokeColor(C['silver']);c.setLineWidth(.4);c.line(L,y-8,R,y-8)
def field(c,k,label,x,y,w,h=23,options=None):
 text(c,x,y+h+6,label,7.8,color=C['muted'])
 args=dict(name=k,tooltip=label,x=x,y=y,width=w,height=h,borderWidth=.5,borderColor=C['silver'],fillColor=colors.HexColor('#F7F9FC'),textColor=C['dark_blue'],fontName='Helvetica',fontSize=10,forceBorder=True)
 if options:c.acroForm.choice(**args,options=['Bitte wählen']+options,value='Bitte wählen',fieldFlags='combo',maxlen=160)
 else:c.acroForm.textfield(**args,maxlen=1400 if h>30 else 160,fieldFlags='multiline' if h>30 else '')

FORMS=[
 ('Beitragserhoehung','Erhöhung Beitragszahlung','Beitragserhöhung',
  'Mein Änderungswunsch: Erhöhung des laufenden Gesamtbeitrags zu meinem bestehenden Vertrag.',
  'Eine Erhöhung kann zusätzliche Kosten, geänderte Leistungen und weitere Gesundheits- oder Risikofragen auslösen.'),
 ('Beitragsreduzierung','Reduzierung Beitragszahlung','Beitragsreduzierung',
  'Mein Änderungswunsch: Reduzierung des laufenden Gesamtbeitrags zu meinem bestehenden Vertrag.',
  'Eine Reduzierung kann Garantien, Versicherungs- und Zusatzleistungen sowie die spätere Altersversorgung mindern.'),
 ('Einmalzahlung','Einmalzahlung','Einmalzahlung',
  'Ich beantrage eine einmalige Zuzahlung in meinen bestehenden Vertrag.',
  'Mindest- und Höchstbeträge, Kosten, Annahmebedingungen sowie gegebenenfalls Identitäts- und Herkunftsnachweise sind tarifabhängig.'),
 ('Kapitalentnahme','Entnahme Kapital','Kapitalentnahme',
  'Ich beantrage eine teilweise Kapitalentnahme aus meinem bestehenden Vertrag. Dies ist keine vollständige Kündigung.',
  'Die Entnahme kann Vertragsguthaben, Garantien und Leistungen mindern sowie Kosten und Steuern auslösen. Geförderte Verträge sind gesondert zu prüfen.'),
]
for slug,title,short,request,hint in FORMS:
 code='04-FO_'+slug;path=OUT/(code+'_v1.2.pdf');c=canvas.Canvas(str(path),pagesize=A4)
 c.setTitle('Löwen Assurance | '+title);c.setAuthor('Löwen Assurance');c.setSubject('Blanko-Kundenauftrag / Änderungswunsch zum bestehenden Vertrag')
 c.setStrokeColor(C['blue']);c.setLineWidth(1.8);c.line(L,H-20,L+108,H-20);c.setStrokeColor(C['silver']);c.line(L+108,H-20,L+136,H-20)
 c.drawImage(str(REPO/STANDARD['logo']),W-65,H-71,width=27,height=32,mask='auto',preserveAspectRatio=True)
 text(c,L,H-42,'LÖWEN ASSURANCE  |  VERTRAGSSERVICE',7.5,color=C['muted'])
 text(c,L,H-82,title,25,'LA-Serif',C['blue'])
 text(c,L,H-103,'Kundenauftrag / Änderungswunsch zum bestehenden Vertrag',9,color=C['muted'])
 text(c,L,H-124,'Vermittlernummer',8.1,color=C['blue'])
 c.acroForm.textfield(name='broker_number',tooltip='Vermittlernummer des Vertriebspartners',x=L+70,y=H-130,width=95,height=16,value='0173/3708',fontName='Helvetica',fontSize=8.3,borderWidth=0,fillColor=colors.white,textColor=C['blue'],fieldFlags='readOnly',forceBorder=False)
 text(c,L+174,H-124,'E-Mail',8.1,color=C['blue'])
 c.acroForm.textfield(name='broker_email',tooltip='Geschäftliche E-Mailadresse des Vertriebspartners',x=L+204,y=H-130,width=FULL-204,height=16,value='loewen-assurance@pro-fina.de',fontName='Helvetica',fontSize=8.3,borderWidth=0,fillColor=colors.white,textColor=C['blue'],fieldFlags='readOnly',forceBorder=False)
 section(c,690,'01','Vertrag und Versicherungsnehmer')
 field(c,'versicherer','Versicherungsgesellschaft',L,646,252);field(c,'vertragsnummer','Versicherungs- / Vertragsnummer',L+267,646,FULL-267)
 field(c,'name','Versicherungsnehmer: Name, Vorname / Firma',L,599,360);field(c,'geburtsdatum','Geburtsdatum (falls erforderlich)',L+375,599,FULL-375)
 field(c,'anschrift','Anschrift: Straße, Hausnummer, PLZ, Ort',L,552,360);field(c,'rueckkontakt','E-Mail / Telefon (optional)',L+375,552,FULL-375)
 section(c,523,'02','Gewünschte Änderung')
 para(c,498,request,9)
 if slug in ('Beitragserhoehung','Beitragsreduzierung'):
  field(c,'beitrag_bisher','Bisheriger Gesamtbeitrag je Zahlweise (EUR)',L,449,252);field(c,'beitrag_neu','Neuer Gesamtbeitrag je Zahlweise (EUR)',L+267,449,FULL-267)
  field(c,'zahlweise','Bisherige Zahlweise',L,402,150,options=['monatlich','vierteljährlich','halbjährlich','jährlich']);field(c,'wirksam_ab','Gewünschter Beginn (TT.MM.JJJJ)',L+165,402,165);field(c,'auftragsart','Bitte auswählen',L+345,402,FULL-345,options=['Änderung beantragen','Zunächst Angebot anfordern'])
  field(c,'hinweise','Anlass / Besonderheiten / gewünschte Befristung (optional)',L,317,FULL,h=48)
 elif slug=='Einmalzahlung':
  field(c,'betrag','Zuzahlungsbetrag (EUR)',L,449,252);field(c,'termin','Gewünschter Zahlungstermin (TT.MM.JJJJ)',L+267,449,FULL-267)
  field(c,'zahlungsweg','Gewünschter Zahlungsweg',L,402,252,options=['Überweisung nach Zahlungsinformation','Lastschrift mit gültigem Mandat']);field(c,'beitragszahler','Name des Zahlenden (falls abweichend)',L+267,402,FULL-267)
  field(c,'hinweise','Hinweise / Herkunft der Mittel (nur soweit angefordert)',L,317,FULL,h=48)
 else:
  field(c,'betrag','Gewünschter Entnahmebetrag (EUR)',L,449,185);field(c,'betrag_art','Betragsangabe',L+200,449,135,options=['Bruttoentnahme','Nettoauszahlung']);field(c,'termin','Gewünschter Termin',L+350,449,FULL-350)
  field(c,'kontoinhaber','Kontoinhaber des Auszahlungskontos',L,402,252);field(c,'iban','IBAN des Auszahlungskontos',L+267,402,FULL-267)
  field(c,'hinweise','Abweichender Empfänger / Rechte Dritter / weitere Hinweise (optional)',L,317,FULL,h=48)
 section(c,291,'03','Prüfung und Bestätigung')
 y=para(c,270,hint)
 y=para(c,y-5,'Es gelten die Bedingungen des jeweiligen Vertrags. Der Versicherer prüft die Umsetzbarkeit und kann eigene Formulare oder weitere Nachweise verlangen. Die Änderung wird erst durch seine Bestätigung verbindlich.')
 if slug=='Einmalzahlung':para(c,y-5,'Zahlung erst nach bestätigter Zahlungsinformation des Versicherers. Dieses Formular enthält kein SEPA-Lastschriftmandat.')
 elif slug=='Kapitalentnahme':para(c,y-5,'Bitte Betrag und Auszahlungsweg bestätigen lassen. Eine Nettoauszahlung kann eine höhere Bruttoentnahme erfordern.')
 field(c,'ort_datum','Ort, Datum',L,158,180,h=20);text(c,L+200,185,'Unterschrift Versicherungsnehmer / Vertretungsberechtigte',8,color=C['muted'])
 c.setStrokeColor(C['silver']);c.setLineWidth(.6);c.line(L,158,L+180,158);c.line(L+200,158,R,158)
 text(c,L,143,'Bei mehreren Berechtigten erforderliche weitere Unterschriften / Zustimmungen gesondert beifügen.',7.5,color=C['muted'])
 footer(c,A4,code,'Version 1.2','13.11.2026','Kundenformular',1,1)
 c.showPage();c.save()
 # Canonical blank choices with fresh appearances (ReportLab cannot author an
 # empty initial combo value). Preserve every interactive field and option.
 from pypdf import PdfReader,PdfWriter
 from pypdf.generic import NameObject,TextStringObject,ArrayObject
 r=PdfReader(path);w=PdfWriter();w.clone_document_from_reader(r);empty={}
 for a in w.pages[0]['/Annots']:
  a=a.get_object()
  if a.get('/FT')=='/Ch':
   a[NameObject('/Opt')]=ArrayObject([TextStringObject('')]+[TextStringObject(str(x)) for x in a['/Opt'] if str(x)!='Bitte wählen'])
   a[NameObject('/DV')]=TextStringObject('');empty[str(a['/T'])]=''
 if empty:w.update_page_form_field_values(None,empty,auto_regenerate=False)
 with path.open('wb') as f:w.write(f)
 print(path)

# Keep PDF appearances consistent with the CRM online editor.
import subprocess
subprocess.run(["node",str(REPO/"scripts/normalize-standard-requests-v111.mjs"),str(OUT),'_v1.2.pdf'],check=True)
