"""Löwen Assurance print layout from the current Office/QM document package."""
from pathlib import Path
import html,json
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph

REPO=Path(__file__).resolve().parents[1]
STANDARD=json.loads((REPO/'docs/loewen-assurance-layout.json').read_text())
PALETTE={key:colors.HexColor(value) for key,value in STANDARD['colors'].items()}
CONTENT_TOP=160

def header(c,page_size,title,subtitle,role,code):
 width,height=page_size;left=38;available=width-left-66
 c.saveState()
 c.setFillColor(PALETTE['paper']);c.rect(0,height-CONTENT_TOP,width,CONTENT_TOP,fill=1,stroke=0)
 c.setStrokeColor(PALETTE['blue']);c.setLineWidth(1.8);c.line(left,height-20,left+107.7,height-20)
 c.setStrokeColor(PALETTE['silver']);c.line(left+107.7,height-20,left+136,height-20)
 c.drawImage(str(REPO/STANDARD['logo']),width-62,height-66,width=24,height=28,mask='auto',preserveAspectRatio=True)
 c.setFillColor(PALETTE['muted']);c.setFont('LA',7.1)
 c.drawString(left,height-40,'CRM-HANDBUCH · '+role)
 style=ParagraphStyle('brand-title',fontName='LA-Serif',fontSize=25,leading=29,textColor=PALETTE['blue'])
 paragraph=Paragraph(html.escape(title),style);_,h=paragraph.wrap(available,65)
 if h>60:raise ValueError('Header title exceeds two lines: '+title)
 paragraph.drawOn(c,left,height-49-h)
 style=ParagraphStyle('brand-subtitle',fontName='LA',fontSize=8.6,leading=12,textColor=PALETTE['muted'])
 paragraph=Paragraph(html.escape(subtitle),style);_,sh=paragraph.wrap(available,35)
 paragraph.drawOn(c,left,height-57-h-sh)
 c.restoreState()

def footer(c,page_size,document_code,version,date,role,page,total):
 width,_=page_size;c.saveState()
 c.setStrokeColor(PALETTE['silver']);c.setLineWidth(.5);c.line(38,44,width-46,44)
 c.setStrokeColor(PALETTE['blue']);c.setLineWidth(1.8);c.line(width-38,44,width-38,89)
 c.setFillColor(PALETTE['muted']);c.setFont('LA',6.2)
 c.drawString(38,30,document_code+' | '+version+' | '+date+' | '+role)
 c.drawRightString(width-38,30,f'Seite {page} von {total}')
 c.restoreState()
