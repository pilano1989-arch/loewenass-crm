"""Generate the blank inventory background and stable field schema."""
from pathlib import Path
import json,sys
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor,white
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

REPO=Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[1]).resolve();OUT.mkdir(parents=True,exist_ok=True)
pdfmetrics.registerFont(TTFont('LA','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('LA-Bold','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))
NAVY=HexColor('#0B2033');BLUE=HexColor('#163A70');TEAL=HexColor('#30B4A7');INK=HexColor('#294259');MUTED=HexColor('#718195');LINE=HexColor('#CBD9E3');PALE=HexColor('#EDF2F5')
W,H=595.28,841.89;fields=[]
c=canvas.Canvas(str(OUT/'inventory-background.pdf'),pagesize=(W,H));c.setTitle('Vertragsbestandsaufnahme | Löwen Assurance');c.setAuthor('Löwen Assurance')
def text(x,y,value,size=8,font='LA',color=INK):
 c.setFillColor(color);c.setFont(font,size);c.drawString(x,y,value)
def field(key,label,x,y,w,h=17,group='Kundendaten',kind='text',options=None,maxlen=100,multiline=False,page=1,repeat=False):
 c.setFillColor(white);c.setStrokeColor(LINE);c.setLineWidth(.45);c.rect(x,y,w,h,fill=1,stroke=1)
 if not repeat:text(x,y+h+3,label,6.6,color=MUTED)
 item=dict(key=key,label=label,group=group,page=page,x=x,y=y,width=w,height=h,type=kind,maxLength=maxlen,multiline=multiline,fontSize=8.2)
 if options:item['options']=options
 fields.append(item)
def header(page,section):
 c.setFillColor(NAVY);c.rect(0,H-102,W,102,fill=1,stroke=0)
 c.setFillColor(TEAL);c.rect(0,H-103,W,3,fill=1,stroke=0)
 c.setFillColor(white);c.roundRect(35,H-79,53,53,8,fill=1,stroke=0)
 c.drawImage(str(REPO/'public/loewenass-icon.png'),41,H-73,width=41,height=41,mask='auto',preserveAspectRatio=True)
 text(104,H-29,'LÖWEN ASSURANCE | BERATUNG',8.3,'LA-Bold',HexColor('#D8E4EE'))
 text(104,H-60,'Vertragsbestandsaufnahme',20,'LA-Bold',white)
 text(104,H-81,section,7.5,color=HexColor('#7ED6D0'))
 if page>1:
  text(35,H-125,'Kunde / Firma',7,color=MUTED);field('customer_name','Kunde / Firma',119,H-130,300,19,page=page,repeat=True,maxlen=100)
  text(434,H-125,'Stand',7,color=MUTED);field('record_date','Stand',468,H-130,92,19,page=page,repeat=True,maxlen=10)
def footer(page):
 c.setStrokeColor(LINE);c.setLineWidth(.6);c.line(35,42,W-35,42)
 text(35,29,'LA-FO-BER-002 | Version 1.1 | 04.11.2026 | Vertraulich',6.5,color=MUTED)
 c.setFillColor(MUTED);c.setFont('LA',6.5);c.drawRightString(W-35,29,f'{page} / 3')
SPARTEN=['Privathaftpflicht','Diensthaftpflicht','Hausrat','Haus- und Grundbesitzerhaftpflicht','Gewässerschadenhaftpflicht','Bauherrenhaftpflicht / Bauleistung','Tierhalterhaftpflicht','Unfall','Wohngebäude','Rechtsschutz','Kfz','Private Krankenvollversicherung','Krankenzusatzversicherung','Pflegeversicherung','Lebensversicherung','Risikolebensversicherung','Berufsunfähigkeit / Dienstunfähigkeit','Berufsunfähigkeits-Zusatzversicherung (BUZ)','Riester-Rente','Basisrente (Rürup)','Private Rentenversicherung','Schwere Krankheiten (Dread Disease)']
def contract(number,top,page):
 title=SPARTEN[number-1];group=f'{number:02d} · {title}';x=35;w=W-70
 c.setFillColor(PALE);c.roundRect(x,top-19,w,19,3,fill=1,stroke=0)
 c.setFillColor(TEAL);c.roundRect(x,top-19,3,19,1,fill=1,stroke=0)
 text(x+9,top-12,f'{number:02d} | {title}',8.1,'LA-Bold',NAVY)
 text(x+353,top-12,'Bestand',6.3,color=MUTED)
 field(f'contract_{number:02d}_status','Bestand',x+391,top-16,110,13,group,'choice',['Offen','Vorhanden','Kein Vertrag','Nicht relevant'],page=page,repeat=True)
 row=top-40
 field(f'contract_{number:02d}_insurer','Gesellschaft',x+8,row,185,14,group,maxlen=70,page=page)
 field(f'contract_{number:02d}_number','Vertragsnummer',x+200,row,173,14,group,maxlen=65,page=page)
 field(f'contract_{number:02d}_care','Betreuung / Beratung',x+380,row,121,14,group,'choice',['Offen','Gewünscht','Nicht gewünscht'],page=page)
 row=top-66
 field(f'contract_{number:02d}_contribution','Beitrag in EUR',x+8,row,110,14,group,maxlen=20,page=page)
 field(f'contract_{number:02d}_frequency','Zahlweise',x+125,row,117,14,group,'choice',['Offen','Monatlich','Vierteljährlich','Halbjährlich','Jährlich','Einmalig'],page=page)
 field(f'contract_{number:02d}_start','Beginn (TT.MM.JJJJ)',x+249,row,121,14,group,maxlen=10,page=page)
 field(f'contract_{number:02d}_end','Ablauf (TT.MM.JJJJ)',x+377,row,124,14,group,maxlen=10,page=page)
header(1,'Verträge erfassen | Betreuung klären | Unterlagen nachhalten')
c.setFillColor(PALE);c.roundRect(35,713,525,19,3,fill=1,stroke=0);c.setFillColor(TEAL);c.roundRect(35,713,3,19,1,fill=1,stroke=0)
text(44,719,'Kundendaten',8.1,'LA-Bold',NAVY)
field('customer_name','Name, Vorname / Firma und Rechtsform',35,682,347,20,maxlen=100)
field('record_date','Stand (TT.MM.JJJJ)',394,682,166,20,maxlen=10)
field('customer_address','Straße und Hausnummer / Firmenanschrift',35,641,347,20,maxlen=100)
field('customer_birth_registration','Geburtsdatum / Geburtsort / Register-Nr.',394,641,166,20,maxlen=70)
field('customer_city','PLZ / Ort',35,600,200,20,maxlen=80)
field('customer_phone','Telefon / Mobil',247,600,145,20,maxlen=35)
field('customer_email','E-Mail',404,600,156,20,maxlen=80)
text(35,580,'Offen ist kein Nein: Ungeklärte Bestände und Betreuungswünsche ausdrücklich offen lassen.',6.8,color=MUTED)
for n in range(1,7):contract(n,565-(n-1)*82,1)
footer(1);c.showPage()
header(2,'Sachschutz, Gesundheit und Vorsorge | Fortsetzung')
for n in range(7,15):contract(n,692-(n-7)*79,2)
footer(2);c.showPage()
header(3,'Arbeitskraft, Leben und Altersvorsorge | Offene Punkte')
for n in range(15,23):contract(n,692-(n-15)*74,3)
field('open_points','Offene Punkte / fehlende Unterlagen / nächste Schritte',35,55,525,29,group='Abschluss',maxlen=220,multiline=True,page=3)
footer(3);c.showPage();c.save()
(OUT/'inventory-schema.json').write_text(json.dumps(dict(id='vertragsbestandsaufnahme',title='Vertragsbestandsaufnahme',pages=3,fields=fields),ensure_ascii=False,indent=2))
print('Inventory background and stable field schema generated.')
