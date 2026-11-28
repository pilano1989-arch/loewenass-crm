"""Update the current role handbooks while retaining private access pages."""
import io,sys,math,os
from pathlib import Path
import fitz
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer
from loewen_document_style import header,footer,CONTENT_TOP

current=Path(sys.argv[1]).resolve();output=Path(sys.argv[2]).resolve()
repo=Path(__file__).resolve().parents[1]
if repo in output.parents or repo==output:raise SystemExit('Write private handbooks outside the checkout.')
output.mkdir(parents=True,exist_ok=True)
font_dir=Path(os.environ.get('CODEX_PRIMARY_RUNTIME_ROOT','/opt/codex/runtimes/codex-primary-runtime'))/'dependencies/native/libreoffice-headless/libreoffice/share/fonts/truetype'
if not font_dir.exists():font_dir=Path('/usr/share/fonts/truetype/liberation2')
pdfmetrics.registerFont(TTFont('LA',str(font_dir/'LiberationSans-Regular.ttf')))
pdfmetrics.registerFont(TTFont('LA-Bold',str(font_dir/'LiberationSans-Bold.ttf')))
for name,suffix in [('LA-Serif','Roman'),('LA-Serif-Bold','Bold')]:
 face=pdfmetrics.EmbeddedType1Face('/usr/share/fonts/type1/urw-base35/P052-'+suffix+'.afm','/usr/share/fonts/X11/Type1/P052-'+suffix+'.pfb');pdfmetrics.registerTypeFace(face);pdfmetrics.registerFont(pdfmetrics.Font(name,face.name,'WinAnsiEncoding'))
pdfmetrics.registerFontFamily('LA',normal='LA',bold='LA-Bold',italic='LA',boldItalic='LA-Bold')
pdfmetrics.registerFontFamily('LA-Serif',normal='LA-Serif',bold='LA-Serif-Bold',italic='LA-Serif',boldItalic='LA-Serif-Bold')
style=ParagraphStyle('body',fontName='LA',fontSize=9.3,leading=14.2,textColor=colors.HexColor('#262A30'),spaceAfter=10)
small=ParagraphStyle('small',parent=style,fontSize=8,leading=12,textColor=colors.HexColor('#627185'))

def spans(page):
 return [s for b in page.get_text('dict')['blocks'] if b['type']==0 for line in b['lines'] for s in line['spans']]

def update_text(page,old,new,color=(.149,.165,.188)):
 matches=[s for s in spans(page) if s['text']==old]
 for s in matches:
  r=fitz.Rect(s['bbox']);r.x0-=.5;r.x1=min(page.rect.width-40,r.x1+40);r.y0-=.5;r.y1+=.5
  rgb=page.get_pixmap().pixel(round(r.x1-2),round((r.y0+r.y1)/2));fill=tuple(c/255 for c in rgb[:3])
  page.add_redact_annot(r,fill=fill);page.apply_redactions(images=0,graphics=0)
  page.insert_text(s['origin'],new,fontsize=s['size'],fontname='LAFont',fontfile=str(font_dir/'LiberationSans-Regular.ttf'),color=color)
 return len(matches)

def one_page(title,role,code,number,total,steps,note):
 stream=io.BytesIO();story=[]
 for i,text in enumerate(steps,1):story.append(Paragraph('<b>'+str(i)+'.</b> '+text,style))
 story.append(Spacer(1,7));story.append(Paragraph(note,small))
 def frame(c,d):header(c,A4,title,'Schritt für Schritt · Bedienstand 06.11.2026',role,code);footer(c,A4,'LA-HB-CRM-001-'+code,'V2.2','06.11.2026',role,number,total)
 SimpleDocTemplate(stream,pagesize=A4,rightMargin=38,leftMargin=38,topMargin=CONTENT_TOP,bottomMargin=59).build(story,onFirstPage=frame,onLaterPages=frame)
 d=fitz.open(stream=stream.getvalue(),filetype='pdf');assert len(d)==1;return d

qm_steps=[
 '<b>Qualitätssicherung</b> mit dem normalen aktiven Admin- oder Backoffice-Konto öffnen. Das Prüfregister lädt direkt. Eine zusätzliche Freigabe des Betriebstagebuchs ist nicht erforderlich.',
 '<b>Stichprobe erfassen</b> wählen. Den Vorgang und Prüfumfang selbst fachlich auswählen und die tatsächliche Prüfung durchführen.',
 'Tatsächliches Prüfdatum, eindeutigen Vorgangsbezug, Prüfumfang und Auswahlgrund eintragen. Eine Vorgangsnummer oder ein Asana-Link dient als Bezug.',
 'Alle fünf internen Kriterien bewerten: Vollständigkeit, Nachvollziehbarkeit, Plausibilität, Dokumentenzuordnung beziehungsweise Fassungen sowie Berechtigungen und Datenschutz. Nicht anwendbare Punkte entsprechend kennzeichnen.',
 'Die <b>Feststellungen und Nachweise</b> konkret erfassen. Beschreiben, was geprüft wurde, welches Ergebnis vorlag und wo der Nachweis auffindbar ist.',
 'Bei einer Abweichung eine konkrete <b>Korrekturmaßnahme</b> und die <b>verantwortliche Person</b> festhalten. Erforderliche Fristen zusätzlich im vorgesehenen Aufgabenprozess vereinbaren.',
 '<b>Prüfvermerk speichern</b> wählen und die Rückmeldung abwarten. Den gespeicherten Eintrag erneut öffnen; Datum, Bezug, Bewertungen und Verantwortung kontrollieren.',
 'Über <b>Prüfregister</b>, <b>Maßnahmen &amp; Verantwortliche</b> und <b>Nachprüfungen</b> zwischen den QM-Prozessen wechseln. Für ältere Nachweise <b>Weitere Prüfvermerke laden</b> verwenden.',
]
bo_follow=[
 '<b>Qualitätssicherung → Maßnahmen &amp; Verantwortliche</b> öffnen. Die Ansicht zeigt die Maßnahmen aus den geladenen Prüfvermerken mit der benannten Zuständigkeit.',
 'Die betroffene Maßnahme und den zugehörigen Prüfvermerk auswählen. Feststellungen, vereinbarten Schritt und verantwortliche Person lesen.',
 'Die Korrektur tatsächlich durchführen lassen und die Wirkung fachlich prüfen. Ein gespeicherter Maßnahmen-Text allein bestätigt keine erfolgreiche Umsetzung.',
 'Im ursprünglichen Prüfvermerk <b>Nachprüfung erfassen</b> wählen. Der Vorgangsbezug und die Verknüpfung zum Ausgangsvermerk werden übernommen.',
 'Das tatsächliche Prüfdatum, den passenden Prüfumfang und die erneuten Kriterienbewertungen eintragen. Nachweise und Ergebnis der Wirksamkeitskontrolle konkret festhalten.',
 'Bei einer fortbestehenden Abweichung die nächste Korrektur und die verantwortliche Person ergänzen. Die vereinbarte Fälligkeit im Aufgabenprozess nachhalten.',
 'Den neuen Prüfvermerk speichern und über <b>Nachprüfungen</b> erneut öffnen. Bezug und Ergebnis kontrollieren. Der erste Vermerk wird nicht überschrieben.',
 'Bei einer unklaren Speicherantwort den Registerstand aktualisieren. Derselbe Entwurf kann erneut gespeichert werden; die technische Entwurfskennung verhindert einen doppelten Nachweis.',
]
admin_follow=[
 '<b>Qualitätssicherung</b> direkt mit der CRM-Anmeldung öffnen. Unter <b>Maßnahmen &amp; Verantwortliche</b> den passenden Prüfvermerk und die vereinbarte Korrektur auswählen.',
 'Die Maßnahme tatsächlich umsetzen lassen und ihre Wirkung prüfen. Im Ausgangsvermerk <b>Nachprüfung erfassen</b> wählen; Datum, Bewertungen, Feststellungen und Nachweise ergänzen.',
 'Die Nachprüfung speichern und in der Ansicht <b>Nachprüfungen</b> kontrollieren. Der ursprüngliche Prüfvermerk bleibt erhalten.',
 'Das <b>Betriebstagebuch</b> bei Bedarf separat als Admin öffnen und mit seinem Zusatzpasswort freigeben. Der Zugang steht unter dem Admin-Zugang in diesem vertraulichen Handbuch.',
 'Mit <b>Aktualisieren</b> neue Ereignisse laden. Arbeitsbereich, Fachbereich und Suche verwenden. Für ältere Ereignisse weitere Einträge laden.',
 'Ein Ereignis öffnen und Zeitpunkt, handelnde Person, Bezug und geänderte Felder prüfen. <b>Stichprobe dazu erfassen</b> übernimmt bei Bedarf genau diesen Bezug in einen noch unbewerteten QM-Entwurf.',
 'Einen tatsächlichen organisatorischen Vermerk über <b>Eintrag hinzufügen</b> erfassen. Bereich, Überschrift und Beschreibung prüfen und speichern; danach ist der Eintrag nicht veränderbar.',
 '<b>Journal sperren</b> sperrt ausschließlich das Tagebuch. Die Qualitätssicherung bleibt unabhängig davon verfügbar. Nach Neuladen oder Kontowechsel das Tagebuch nur bei Bedarf erneut freigeben.',
]

for role,label,code in [('Admin_vertraulich','ADMIN · VERTRAULICH','A'),('Backoffice','BACKOFFICE','B'),('Vertriebspartner','VERTRIEBSPARTNER','V')]:
 name='LoewenAss_CRM_Handbuch_'+role+'.pdf';doc=fitz.open(current/name);total=len(doc)
 # Correct the role legend without reauthoring the surrounding layout.
 assert update_text(doc[0],'Bedienstand 04.11.2026 · Administration, Backoffice und Vertrieb','Bedienstand 06.11.2026 · Administration, Backoffice und Vertrieb')==1
 pg=doc[0];blocks=pg.get_text('dict')['blocks'];target=next(b for b in blocks if b['type']==0 and any('Backoffice' in s['text'] for line in b['lines'] for s in line['spans']) and b['bbox'][1]>300)
 right=[s for line in target['lines'] for s in line['spans'] if s['bbox'][0]>150]
 rect=fitz.Rect(min(s['bbox'][0]for s in right)-1,min(s['bbox'][1]for s in right)-1,560,max(s['bbox'][3]for s in right)+2.5)
 rgb=pg.get_pixmap().pixel(552,round(rect.y0+2));fill=tuple(c/255 for c in rgb[:3]);pg.add_redact_annot(rect,fill=fill);pg.apply_redactions(images=0,graphics=0)
 text='Kundenakten, Unterlagen, Investments, Empfehlungen, Kundenabschluss, Archiv und Qualitätssicherung. Mitarbeiterverwaltung und Betriebstagebuch: nur Admin.'
 available=pg.insert_textbox(rect,text,fontsize=8.3,fontname='LAFont',fontfile=str(font_dir/'LiberationSans-Regular.ttf'),lineheight=1.3,color=(.149,.165,.188));assert available>=0,(role,available)
 if role!='Vertriebspartner':
  index=27 if role=='Admin_vertraulich' else 24
  replacement=one_page('Eine QM-Prüfung dokumentieren',label,code,index+1,total,qm_steps,'Die Auswahl und Durchführung der Stichproben bleiben deine Aufgabe. Die Qualitätsansicht öffnet das Betriebstagebuch nicht. Sie zeigt ausschließlich die vorgesehenen QM-Nachweise.')
  doc.delete_page(index);doc.insert_pdf(replacement,start_at=index)
  index=28 if role=='Admin_vertraulich' else 25
  title='Journal und Nachprüfung nutzen' if role=='Admin_vertraulich' else 'Maßnahmen und Nachprüfung'
  replacement=one_page(title,label,code,index+1,total,admin_follow if role=='Admin_vertraulich' else bo_follow,'Gespeicherte Prüfungen und Nachprüfungen sind getrennte Nachweise. Das Betriebstagebuch bleibt ein ausschließlich dem Admin vorbehaltener Bereich.')
  doc.delete_page(index);doc.insert_pdf(replacement,start_at=index)
  if role=='Backoffice':assert update_text(doc[2],'Journal und Nachprüfung nutzen','Maßnahmen und Nachprüfung')==1
 for p in doc:
  old=next((s['text']for s in spans(p)if s['text'].startswith('LA-HB-CRM-001-')),None)
  if old:update_text(p,old,'LA-HB-CRM-001-'+code+' | V2.2 | 06.11.2026 | '+label,(.384,.443,.522))
 doc.set_metadata({**doc.metadata,'title':'Löwen Assurance · CRM-Handbuch · '+label,'subject':'Version 2.2 · QM-Zugriff unabhängig vom Admin-Tagebuch'})
 doc.save(output/name,garbage=4,deflate=True)
 assert len(fitz.open(output/name))==total
 print(name,total)
