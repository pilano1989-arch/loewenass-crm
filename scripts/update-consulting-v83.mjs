/** Add canonical fields to the supplied pyramid; preserve its two original pages. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {PDFDocument,PDFName,PDFString,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {CONSULTING_ASSETS,CONSULTING_CATALOG} from '../server/consulting-assets.mjs';

const [strategyPath,outputDirectory]=process.argv.slice(2);
if(!strategyPath||!outputDirectory)throw Error('Pass the corrected strategy PDF and an output directory outside the checkout.');
const output=path.resolve(outputDirectory);
if(output===process.cwd()||output.startsWith(process.cwd()+'/'))throw Error('Write deliverables outside the source checkout.');
await fs.mkdir(output,{recursive:true});
const source=CONSULTING_ASSETS.beduerfnispyramide;
if(source.schema)throw Error('The pyramid is already upgraded. Use the original source revision to regenerate.');
const pdf=await PDFDocument.load(Buffer.from(source.blank,'base64'));pdf.registerFontkit(fontkit);
const font=await pdf.embedFont(await fs.readFile('public/advice-fonts/LA-Sans.ttf'),{subset:false});
const page=pdf.getPage(1),form=pdf.getForm(),ink=rgb(.1,.22,.3),teal=rgb(.15,.63,.61);
const schema={id:'beduerfnispyramide',title:'Bedürfnispyramide für Versicherungen',pages:2,fields:[]};
function field(key,label,group,top,x,width,height=17,extras={}){
 const item={key,label,group,page:2,x,y:540-top-height,width,height,type:'text',maxLength:15,multiline:false,fontSize:9,...extras};
 schema.fields.push(item);
 const widget=item.type==='choice'?form.createDropdown(key):form.createTextField(key);
 widget.acroField.dict.set(PDFName.of('TU'),PDFString.of(label));
 if(item.type==='choice'){widget.addOptions(item.options);widget.select(item.options[0]);}
 else{widget.setMaxLength(item.maxLength);if(item.multiline)widget.enableMultiline();}
 widget.addToPage(page,{x:item.x,y:item.y,width:item.width,height:item.height,borderWidth:0,backgroundColor:undefined,textColor:ink,font});
 widget.setFontSize(item.fontSize);
}
function heading(text,top){page.drawText(text,{x:407,y:540-top-9,size:9,font,color:teal});}
heading('Kunde / Bezug',79);field('pyramid_customer','Kunde / Bezug','Gesprächsrahmen',93,407,291,19,{maxLength:80});
heading('Stand (TT.MM.JJJJ)',124);field('pyramid_date','Stand (TT.MM.JJJJ)','Gesprächsrahmen',138,407,291,18,{maxLength:10});
heading('Beitragszeitraum für die eingetragenen Euro-Beträge',168);
field('pyramid_period','Beitragszeitraum für alle Beträge','Gesprächsrahmen',183,407,291,20,{type:'choice',options:['Offen','monatlich','vierteljährlich','halbjährlich','jährlich','abweichend (in Notizen erläutert)'],maxLength:50});
const amounts=[
 ['capital','Vermögensaufbau','Absicherung der Zukunft',139.92,152.37],
 ['household','Hausrat','Vermögensabsicherung',206,151.59],
 ['legal','Rechtsschutz','Vermögensabsicherung',223.22,151.59],
 ['liability','Privathaftpflicht','Vermögensabsicherung',240.76,151.59],
 ['occupation','Berufsunfähigkeit','Existenzabsicherung',307.30,151.84],
 ['abilities','Grundfähigkeit','Existenzabsicherung',324.52,151.84],
 ['accident','Unfall','Existenzabsicherung',342.06,151.84],
 ['sickpay','Krankentagegeld','Existenzabsicherung',359.15,151.84],
 ['health','Krankenversicherung','Grundabsicherung',424.01,151.84],
 ['building','Wohngebäude','Grundabsicherung',441.98,151.84],
 ['energy','Strom','Grundabsicherung',459.52,151.84],
 ['car','Kfz-Versicherung','Grundabsicherung',476.61,151.84],
];
for(const [key,label,group,top,x] of amounts)field('pyramid_'+key,label+' · Beitrag in EUR',group,top+2,x+2,62.16,13.45);
heading('Gesprächsnotizen / vereinbarte nächste Schritte',218);
field('pyramid_notes','Gesprächsnotizen und nächste Schritte','Gesprächsnotizen',234,407,291,257,{maxLength:1500,multiline:true,fontSize:9});
form.updateFieldAppearances(font);pdf.setTitle(schema.title+' | Löwen Assurance');pdf.setAuthor('Löwen Assurance');
pdf.catalog.set(PDFName.of('Lang'),PDFString.of('de-DE'));
const bytes=await pdf.save(),pyramidPath=path.join(output,'LA_Beduerfnispyramide_Versicherungen_ausfuellbar.pdf');
await fs.writeFile(pyramidPath,bytes);
const pyramidMetadata={...source.metadata,editable:true,version:'1.0 · 04.11.2026',description:'Absicherungsbereiche, zwölf Beiträge, Kundenbezug, Beitragszeitraum und Gesprächsnotizen. Online ausfüllbar und als PDF weiterbearbeitbar.'};
const strategyMetadata={...CONSULTING_ASSETS['core-satellite'].metadata,version:'1.1 · 04.11.2026',description:'Core-Satellite-Grafik mit vollständigem Technologie-Kreis und Randabstand. Originalschrift Grandview Display beibehalten.'};
const assets={...CONSULTING_ASSETS,beduerfnispyramide:{metadata:pyramidMetadata,editable:Buffer.from(bytes).toString('base64'),schema},'core-satellite':{metadata:strategyMetadata,blank:(await fs.readFile(strategyPath)).toString('base64')}};
// A blank download is the same empty canonical form used by the editor. Store
// these bytes once; authenticated API format names remain backward compatible.
for(const asset of Object.values(assets))if(asset.editable)delete asset.blank;
const catalog=CONSULTING_CATALOG.map(item=>assets[item.id].metadata);
await fs.writeFile('server/consulting-assets.mjs','// Server-only authenticated templates. Canonical empty forms are stored once.\nexport const CONSULTING_ASSETS = '+JSON.stringify(assets)+';\nfor(const asset of Object.values(CONSULTING_ASSETS))if(asset.editable)asset.blank=asset.editable;\nexport const CONSULTING_CATALOG = '+JSON.stringify(catalog)+';\n');
console.log(JSON.stringify({pyramidPath,pages:pdf.getPageCount(),fields:schema.fields.length,editableDocuments:catalog.filter(x=>x.editable).length,strategyUpdated:true}));
