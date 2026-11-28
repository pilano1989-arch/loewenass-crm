import {createHash} from 'node:crypto';import {CONSULTING_ASSETS} from '../server/consulting-assets.mjs';import {CONSULTING_FINGERPRINTS} from '../server/consulting-control-manifest.mjs';
for(const m of CONSULTING_FINGERPRINTS){const a=CONSULTING_ASSETS[m.id],actual=createHash('sha256').update(JSON.stringify({blank:a.blank,editable:a.editable||null,schema:a.schema||null})).digest('hex');if(actual!==m.fingerprint)throw Error('Dokumentenfingerabdruck aktualisieren: '+m.id);}
process.stdout.write('Document source fingerprints verified\n');
