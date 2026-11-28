// A release check must never silently omit the isolated database tests.
import {access,readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isAbsolute} from 'node:path';
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
if(!modulePath || !isAbsolute(modulePath))throw Error('Set LOEWENASS_PGLITE_MODULE to the absolute PGlite 0.5.8 ESM entry path. No complete acceptance run without database tests.');
await access(modulePath);
const {PGlite}=await import(pathToFileURL(modulePath).href);
if(typeof PGlite!=='function')throw Error('Invalid PGlite module');
const cwd=fileURLToPath(new URL('..',import.meta.url));
const tests=(await readdir(new URL('../tests/',import.meta.url))).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>'tests/'+f);
for(const [command,args] of [['npm',['run','build']],[process.execPath,['--test','--test-concurrency=1','--test-reporter=spec',...tests]]]) {
 const result=spawnSync(command,args,{cwd,env:process.env,stdio:'inherit'});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status??1);
}
