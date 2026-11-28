/** Import replacement reference PDFs without reauthoring their page artwork. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {PDFDocument,PDFName,PDFDict,PDFArray} from 'pdf-lib';
import {CONSULTING_ASSETS,CONSULTING_CATALOG} from '../server/consulting-assets.mjs';

const [pyramidPath,strategyPath,blankOutput]=process.argv.slice(2);
if(!pyramidPath||!strategyPath||!blankOutput)throw Error('Pass the two supplied PDFs and an output path outside the checkout.');
if(path.resolve(blankOutput).startsWith(process.cwd()+'/'))throw Error('Write the PDF outside the checkout.');
const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'loewen-consulting-'));
let pyramidBytes,strategyBytes;
try{
 for(const [kind,input] of [['pyramid',pyramidPath],['strategy',strategyPath]])execFileSync('python3',['scripts/normalize-consulting-reference.py',input,path.join(temporary,kind+'.pdf'),kind],{stdio:'pipe'});
 pyramidBytes=await fs.readFile(path.join(temporary,'pyramid.pdf'));
 strategyBytes=await fs.readFile(path.join(temporary,'strategy.pdf'));
}finally{await fs.rm(temporary,{recursive:true,force:true});}
const pyramid=await PDFDocument.load(pyramidBytes),strategy=await PDFDocument.load(strategyBytes);
const previous=CONSULTING_ASSETS.beduerfnispyramide,schema=previous.schema;
if(pyramid.getPageCount()!==3||strategy.getPageCount()!==1)throw Error('Unexpected page count.');
const form=pyramid.getForm(),fields=form.getFields(),expected=new Map(schema.fields.map(item=>[item.key,item]));
if(fields.length!==67||expected.size!==67)throw Error('All 67 comparison fields are required.');
for(const field of fields){
 const key=field.getName(),item=expected.get(key);
 if(!item||typeof field.getText!=='function')throw Error('Unexpected field: '+key);
 const widgets=field.acroField.getWidgets();
 if(widgets.length!==1)throw Error('Unexpected widget count: '+key);
 const widget=widgets[0],rect=widget.getRectangle();
 for(const coordinate of ['x','y','width','height'])if(Math.abs(rect[coordinate]-item[coordinate])>.05)throw Error('Changed input box: '+key);
 const page=pyramid.getPages().findIndex(page=>(page.node.lookupMaybe(PDFName.of('Annots'),PDFArray)?.asArray()||[]).some(ref=>pyramid.context.lookup(ref)===widget.dict));
 if(page!==item.page-1)throw Error('Changed input page: '+key);
 if(field.getText())throw Error('A blank template must not contain sample values.');
 const parent=widget.dict.lookupMaybe(PDFName.of('Parent'),PDFDict);
 if(parent&&parent!==field.acroField.dict)throw Error('Ambiguous field tree: '+key);
}
const reopened=(await PDFDocument.load(pyramidBytes)).getForm().getFields();
if(reopened.length!==67||reopened.some(field=>field.getText()))throw Error('Template values are not empty.');
await fs.mkdir(path.dirname(blankOutput),{recursive:true});
await fs.writeFile(blankOutput,pyramidBytes);

const pyramidMetadata={...previous.metadata,version:'2.1 · 04.11.2026'};
const strategyMetadata={...CONSULTING_ASSETS['core-satellite'].metadata,version:'1.2 · 04.11.2026'};
const assets={...CONSULTING_ASSETS,
 beduerfnispyramide:{metadata:pyramidMetadata,editable:Buffer.from(pyramidBytes).toString('base64'),schema},
 'core-satellite':{metadata:strategyMetadata,blank:strategyBytes.toString('base64')},
};
for(const asset of Object.values(assets))if(asset.editable)delete asset.blank;
const catalog=CONSULTING_CATALOG.map(item=>item.id===pyramidMetadata.id?pyramidMetadata:item.id===strategyMetadata.id?strategyMetadata:item);
await fs.writeFile('server/consulting-assets.mjs','// Server-only authenticated templates. Canonical empty forms are stored once.\nexport const CONSULTING_ASSETS = '+JSON.stringify(assets)+';\nfor(const asset of Object.values(CONSULTING_ASSETS))if(asset.editable)asset.blank=asset.editable;\nexport const CONSULTING_CATALOG = '+JSON.stringify(catalog)+';\n');
console.log(JSON.stringify({pyramidPages:3,canonicalFields:67,emptyDefaults:true,strategyPages:1,strategyBytes:strategyBytes.length}));
