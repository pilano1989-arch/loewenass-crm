import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';
import {CONSULTING_ASSETS as assets,CONSULTING_CATALOG as catalog} from '../server/consulting-assets.mjs';
import {CONSULTING_FINGERPRINTS as marks} from '../server/consulting-control-manifest.mjs';
const root=process.argv[2];if(!root)throw Error('PDF directory required');
for(const id of ['beitragserhoehung','beitragsreduzierung','einmalzahlung','kapitalentnahme']){
 const a=assets[id],filename=a.metadata.filename.replace('_v1.0.pdf','_v1.1.pdf');
 a.metadata={...a.metadata,filename,version:'1.1 · 13.11.2026',description:'Ausfüllbarer Kundenauftrag zur Weiterleitung an die Gesellschaft im aktuellen Löwen-Assurance-Layout. Vermittlernummer 0173/3708.'};
 a.editable=(await fs.readFile(path.join(root,filename))).toString('base64');a.blank=a.editable;
 a.schema.fields=JSON.parse(await fs.readFile(path.join(root,filename.replace('.pdf','.schema.json')),'utf8'));
 catalog[catalog.findIndex(d=>d.id===id)]=a.metadata;
 marks.find(m=>m.id===id).fingerprint=createHash('sha256').update(JSON.stringify({blank:a.blank,editable:a.editable,schema:a.schema})).digest('hex');
}
for(const a of Object.values(assets))if(a.editable)delete a.blank;
await fs.writeFile(new URL('../server/consulting-assets.mjs',import.meta.url),'// Server-only authenticated templates. Canonical empty forms are stored once.\nexport const CONSULTING_ASSETS = '+JSON.stringify(assets)+';\nfor(const asset of Object.values(CONSULTING_ASSETS))if(asset.editable)asset.blank=asset.editable;\nexport const CONSULTING_CATALOG = '+JSON.stringify(catalog)+';\n');
await fs.writeFile(new URL('../server/consulting-control-manifest.mjs',import.meta.url),'// Fingerprints bind approval to the exact source PDF and schema.\nexport const CONSULTING_FINGERPRINTS='+JSON.stringify(marks,null,2)+';\n');
