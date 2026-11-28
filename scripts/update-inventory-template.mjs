import fs from 'node:fs/promises';
import {PDFDocument,PDFName,PDFString,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {CONSULTING_ASSETS,CONSULTING_CATALOG} from '../server/consulting-assets.mjs';
const [directory,output]=process.argv.slice(2);if(!directory||!output)throw Error('Pass background directory and output PDF path.');
const schema=JSON.parse(await fs.readFile(directory+'/inventory-schema.json','utf8'));
const previous=CONSULTING_ASSETS.vertragsbestandsaufnahme.schema;
if(JSON.stringify(previous.fields.map(f=>f.key))!==JSON.stringify(schema.fields.map(f=>f.key)))throw Error('Field compatibility changed.');
const pdf=await PDFDocument.load(await fs.readFile(directory+'/inventory-background.pdf'));pdf.registerFontkit(fontkit);
const font=await pdf.embedFont(await fs.readFile('public/advice-fonts/LA-Sans.ttf'),{subset:false}),form=pdf.getForm(),made=new Map();
for(const item of schema.fields){
 let field=made.get(item.key);
 if(!field){field=item.type==='choice'?form.createDropdown(item.key):form.createTextField(item.key);made.set(item.key,field);field.acroField.dict.set(PDFName.of('TU'),PDFString.of(item.label));if(item.type==='choice'){field.addOptions(item.options);field.select(item.options[0]);}else{field.setMaxLength(item.maxLength);if(item.multiline)field.enableMultiline();}}
 field.addToPage(pdf.getPage(item.page-1),{x:item.x+1,y:item.y+1,width:item.width-2,height:item.height-2,borderWidth:.4,borderColor:rgb(.79,.85,.89),backgroundColor:undefined,textColor:rgb(.1,.22,.35),font});field.setFontSize(item.fontSize||9);
}
form.updateFieldAppearances(font);pdf.setTitle('Vertragsbestandsaufnahme | Löwen Assurance');pdf.setAuthor('Löwen Assurance');pdf.catalog.set(PDFName.of('Lang'),PDFString.of('de-DE'));
const bytes=await pdf.save();await fs.writeFile(output,bytes);
const metadata={...CONSULTING_ASSETS.vertragsbestandsaufnahme.metadata,filename:'02-FO_Vertragsbestandsaufnahme_V1-1.pdf',version:'1.1 · 04.11.2026'};
const assets={...CONSULTING_ASSETS,vertragsbestandsaufnahme:{metadata,blank:Buffer.from(bytes).toString('base64'),editable:Buffer.from(bytes).toString('base64'),schema}};
const catalog=CONSULTING_CATALOG.map(item=>item.id===metadata.id?metadata:item);
await fs.writeFile('server/consulting-assets.mjs','// Server-only: authenticated internal template downloads. Generated from owner-supplied blank PDFs.\nexport const CONSULTING_ASSETS = '+JSON.stringify(assets)+';\nexport const CONSULTING_CATALOG = '+JSON.stringify(catalog)+';\n');
console.log(JSON.stringify({pages:pdf.getPageCount(),canonicalFields:made.size,widgets:schema.fields.length,version:metadata.version,otherDocumentsPreserved:true}));
