import {PDFDocument,PDFTextField,PDFDropdown,PDFName,PDFString,PDFNumber,PDFDict,PDFArray} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

export function uniqueConsultingFields(schema){return [...new Map(schema.fields.map(item=>[item.key,item])).values()];}
export function emptyConsultingValues(schema){return Object.fromEntries(uniqueConsultingFields(schema).map(item=>[item.key,item.type==='choice'?item.options[0]:'']));}

function normalizedValue(item,value){
 if(typeof value!=='string')throw Error('Ungültiger Wert für '+item.label+'.');
 const text=value.replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim();
 if(item.type==='choice'){if(!item.options.includes(text))throw Error('Bitte eine gültige Auswahl für '+item.label+' treffen.');}
 else if(text.length>item.maxLength)throw Error(item.label+': Bitte den Text auf '+item.maxLength+' Zeichen kürzen.');
 return text;
}

function countLines(value,font,size,width){
 let count=0;
 for(const paragraph of value.split('\n')){
  let current='';
  for(const word of paragraph.split(/\s+/)){
   if(font.widthOfTextAtSize(word,size)>width)return Infinity;
   const next=current?current+' '+word:word;
   if(current&&font.widthOfTextAtSize(next,size)>width){count++;current=word;}else current=next;
  }
  count++;
 }
 return count;
}

export async function fillConsultingPdf(templateBytes,schema,values,fontBytes){
 const pdf=await PDFDocument.load(templateBytes);pdf.registerFontkit(fontkit);
 if(pdf.getPageCount()!==schema.pages)throw Error('Die Vorlage passt nicht zum Formular. Bitte erneut öffnen.');
 const font=await pdf.embedFont(fontBytes,{subset:false}),characters=new Set(font.getCharacterSet()),form=pdf.getForm();
 for(const item of uniqueConsultingFields(schema)){
  const value=normalizedValue(item,values[item.key]??(item.type==='choice'?item.options[0]:''));
  for(const char of value)if(char!=='\n'&&!characters.has(char.codePointAt(0)))throw Error(item.label+': Das Zeichen „'+char+'“ kann nicht in der PDF dargestellt werden.');
  const field=form.getField(item.key);
  if(item.type==='choice'&&field instanceof PDFDropdown){field.select(value);field.updateAppearances(font);field.setFontSize(item.fontSize||9);}
  else if(item.type==='text'&&field instanceof PDFTextField){
   const occurrences=schema.fields.filter(candidate=>candidate.key===item.key),width=Math.min(...occurrences.map(f=>f.width))-8;
   let size=item.fontSize||9;
   if(!item.multiline)while(size>7&&font.widthOfTextAtSize(value,size)>width)size=Math.max(7,size-.25);
   const fits=item.multiline?countLines(value,font,size,width)*size*1.2<=item.height-5:font.widthOfTextAtSize(value,size)<=width;
   if(!fits)throw Error(item.label+': Der Text passt nicht vollständig in das PDF-Feld. Bitte kürzen; weitere Hinweise in den offenen Punkten festhalten.');
   field.setMaxLength(item.maxLength);field.setText(value);field.updateAppearances(font);field.setFontSize(size);
  }else throw Error('Das Feld '+item.label+' ist in dieser Vorlage nicht bearbeitbar.');
 }
 form.updateFieldAppearances(font);
 pdf.setTitle(schema.title||'Beratungsunterlage');pdf.setProducer('Löwen Assurance · Beratungsunterlagen');
 pdf.catalog.set(PDFName.of('Lang'),PDFString.of('de-DE'));
 return pdf.save();
}

/** @returns {Promise<Record<string,string>>} */
export async function readConsultingValues(bytes,schema){
 const pdf=await PDFDocument.load(bytes);
 if(pdf.getPageCount()!==schema.pages)throw Error('Bitte eine ausgefüllte PDF derselben Vorlage auswählen.');
 const form=pdf.getForm();
 /** @type {Record<string,string>} */
 const values={};
 for(const item of uniqueConsultingFields(schema)){
  let field;try{field=form.getField(item.key);}catch{throw Error('Diese PDF enthält nicht die Felder der gewählten Vorlage.');}
  const value=field instanceof PDFTextField?field.getText()||'':field instanceof PDFDropdown?field.getSelected()[0]||item.options?.[0]:null;
  if(value===null)throw Error('Die PDF enthält einen unerwarteten Feldtyp.');
  values[item.key]=normalizedValue(item,value);
 }
 return values;
}

export async function consultingPdfPreview(bytes){
 const pdf=await PDFDocument.load(bytes);
 for(const field of pdf.getForm().getFields())field.enableReadOnly();
 // Also cover the unnamed widgets in an unchanged source PDF. The downloadable
 // file is kept separate; this derived preview must not invite unsaved edits.
 for(const page of pdf.getPages()){
  const annotations=page.node.lookupMaybe(PDFName.of('Annots'),PDFArray);
  for(const reference of annotations?.asArray()||[]){const widget=pdf.context.lookup(reference);if(widget instanceof PDFDict&&widget.get(PDFName.of('Subtype'))===PDFName.of('Widget')){const parent=widget.lookupMaybe(PDFName.of('Parent'),PDFDict)||widget;const flags=parent.lookupMaybe(PDFName.of('Ff'),PDFNumber)?.asNumber()||0;parent.set(PDFName.of('Ff'),PDFNumber.of(flags|1));}}
 }
 return pdf.save();
}
