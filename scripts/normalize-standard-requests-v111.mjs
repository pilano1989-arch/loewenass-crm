// Embed the approved body font for consistent form appearances in PDF viewers.
import fs from 'node:fs/promises';import path from 'node:path';
import {PDFDocument} from 'pdf-lib';import fontkit from '@pdf-lib/fontkit';
const out=process.argv[2];if(!out)throw Error('Output directory required');
const fontBytes=await fs.readFile('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf');
for(const name of (await fs.readdir(out)).filter(n=>/^04-FO_.*\.pdf$/.test(n)&&(!process.argv[3]||n.endsWith(process.argv[3])))){
 const file=path.join(out,name),pdf=await PDFDocument.load(await fs.readFile(file));pdf.registerFontkit(fontkit);
 const font=await pdf.embedFont(fontBytes,{subset:false}),form=pdf.getForm();
 for(const f of form.getFields()){
  const size=f.getName().startsWith('broker_')?8.3:10;
  f.acroField.setDefaultAppearance('/Helv '+size+' Tf 0 g');
  if(typeof f.setFontSize==='function')f.setFontSize(size);
  form.markFieldAsDirty(f.ref);
 }
 form.updateFieldAppearances(font);await fs.writeFile(file,await pdf.save());
}
