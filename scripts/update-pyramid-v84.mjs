/** Replace the pyramid with the owner's three-page Löwen Assurance reference. */
import fs from 'node:fs/promises';
import {PDFDocument,PDFName,PDFArray,PDFDict,PDFString,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {CONSULTING_ASSETS,CONSULTING_CATALOG} from '../server/consulting-assets.mjs';
const [sourcePath,outputPath]=process.argv.slice(2);
if(!sourcePath||!outputPath)throw Error('Pass the source PDF and an output PDF path outside the checkout.');
if(outputPath.startsWith(process.cwd()+'/'))throw Error('Write the deliverable outside the source checkout.');
const pdf=await PDFDocument.load(await fs.readFile(sourcePath));
if(pdf.getPageCount()!==3)throw Error('Expected the three-page Löwen Assurance reference.');
const positions=new Map();
for(const [index,page] of pdf.getPages().entries()){
 const annotations=page.node.lookupMaybe(PDFName.of('Annots'),PDFArray),keep=[];
 for(const ref of annotations?.asArray()||[]){
  const widget=pdf.context.lookup(ref);
  if(!(widget instanceof PDFDict)||widget.get(PDFName.of('Subtype'))!==PDFName.of('Widget')){keep.push(ref);continue;}
  const parent=widget.lookupMaybe(PDFName.of('Parent'),PDFDict)||widget,name=parent.lookup(PDFName.of('T'),PDFString).decodeText();
  if(positions.has(name))throw Error('Duplicate source field: '+name);
  const rect=widget.lookup(PDFName.of('Rect'),PDFArray).asRectangle();
  positions.set(name,{page:index+1,...rect});
 }
 page.node.set(PDFName.of('Annots'),pdf.context.obj(keep));
}
if(positions.size!==67)throw Error('Expected all 67 original input boxes.');
// Rebuild from the original widgets. The supplied AcroForm registers only one
// of the 67 boxes; all values must be canonical for reopen/import to work.
pdf.catalog.delete(PDFName.of('AcroForm'));pdf.registerFontkit(fontkit);
const form=pdf.getForm(),font=await pdf.embedFont(await fs.readFile('public/advice-fonts/LA-Sans.ttf'),{subset:true});
for(const [index,page] of pdf.getPages().entries())page.drawText((index+1)+' | 3',{x:786.4889,y:page.getHeight()-118.9,size:7,font,color:rgb(184/255,194/255,207/255)});
const stageNames=['Grundlage ordnen','Existenz absichern','Vermögen absichern','Zukunft gestalten'];
const topics=[
 ['Kranken- und Pflegeversicherung','Strom und Gas','KFZ- und Wohngebäudeversicherung','Verbindlichkeiten und laufende Raten','Notgroschen und monatliche Liquidität'],
 ['Berufs- und Dienstunfähigkeit','Grundfähigkeits- und Unfallschutz','Krankentagegeld und längere Krankheit','Hinterbliebenen- und Kreditschutz','Pflege- und Gesundheitsvorsorge'],
 ['Privat- und Tierhalterhaftpflicht','Hausrat und Elementarschäden','Rechtsschutz nach Lebensbereichen','Gebäude-, Eigentums- und Elementarrisiken','Gewerbehaftpflicht, Inhalt und Rechtsschutz'],
 ['Altersvorsorge und persönliche Rentenlücke','Investment und Vermögensaufbau','Vermögenswirksame Leistungen','Kindervorsorge und Ausbildungsziele','Rücklagen, Tilgung und größere Lebensziele'],
];
const schema={id:'beduerfnispyramide',title:'Bedürfnispyramide für finanzielle Sicherheit',pages:3,guidance:'Vergleich auf Seite 3: Heute und Neu als monatliche Euro-Beträge eintragen. Differenz = Neu minus Heute; Minus bedeutet Ersparnis, Plus bedeutet Mehrkosten. Differenzen und Salden selbst berechnen und prüfen. Leere Felder bleiben ungeklärt; 0 nur bei geklärtem Nullbetrag verwenden.',fields:[]};
function add(key,label,group){
 const position=positions.get(key);if(!position)throw Error('Missing original box: '+key);
 const item={key,label,group,...position,type:'text',maxLength:12,multiline:false,fontSize:7};schema.fields.push(item);
 const field=form.createTextField(key);field.acroField.dict.set(PDFName.of('TU'),PDFString.of(label));field.setMaxLength(item.maxLength);
 field.setText('');field.addToPage(pdf.getPage(position.page-1),{x:position.x,y:position.y,width:position.width,height:position.height,borderWidth:.5,borderColor:rgb(.73,.77,.82),backgroundColor:rgb(1,1,1),textColor:rgb(.027,.106,.2),font});field.setFontSize(7);
}
for(let stage=1;stage<=4;stage++){
 const group=stage+' · '+stageNames[stage-1];
 for(let row=1;row<=5;row++)for(const [suffix,column] of [['heute','Heute'],['neu','Neu'],['diff','Differenz + / -']])add('s'+stage+'_r'+row+'_'+suffix,topics[stage-1][row-1]+' · '+column,group);
 add('s'+stage+'_saldo','Stufensaldo pro Monat · '+stageNames[stage-1],group);
}
add('gesamt_monat','Gesamt pro Monat','Gesamtbilanz');add('gesamt_jahr','Gesamt pro Jahr','Gesamtbilanz');add('frei_zukunft','Frei für Zukunftsziele pro Monat','Gesamtbilanz');
form.updateFieldAppearances(font);pdf.catalog.set(PDFName.of('Lang'),PDFString.of('de-DE'));
pdf.setTitle(schema.title+' | Löwen Assurance');pdf.setAuthor('Löwen Assurance');
const bytes=await pdf.save();await fs.writeFile(outputPath,bytes);
const previous=CONSULTING_ASSETS.beduerfnispyramide.metadata;
const metadata={...previous,title:schema.title,filename:'02-FO_Beduerfnispyramide_finanzielle_Sicherheit_V2-0.pdf',version:'2.0 · 04.11.2026',pages:3,editable:true,description:'Löwen-Assurance-Vorlage mit Pyramide, Gesprächslogik und Vergleich von Ersparnissen und Mehrkosten. Alle 67 Felder der dritten Seite online ausfüllbar.'};
const assets={...CONSULTING_ASSETS,beduerfnispyramide:{metadata,editable:Buffer.from(bytes).toString('base64'),schema}};
for(const asset of Object.values(assets))if(asset.editable)delete asset.blank;
const catalog=CONSULTING_CATALOG.map(item=>item.id===metadata.id?metadata:item);
await fs.writeFile('server/consulting-assets.mjs','// Server-only authenticated templates. Canonical empty forms are stored once.\nexport const CONSULTING_ASSETS = '+JSON.stringify(assets)+';\nfor(const asset of Object.values(CONSULTING_ASSETS))if(asset.editable)asset.blank=asset.editable;\nexport const CONSULTING_CATALOG = '+JSON.stringify(catalog)+';\n');
console.log(JSON.stringify({pages:3,canonicalFields:form.getFields().length,allSourceBoxesPreserved:true,blankValues:true,outputPath}));
