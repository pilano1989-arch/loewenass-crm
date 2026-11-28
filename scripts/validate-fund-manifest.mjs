import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const currencies={LU0099574567:'EUR',LU0122379950:'USD',LU0172157280:'EUR',IE00BGV5VN51:'USD'};
const fundHosts=['fondsweb.com','fondsweb.de','fidelity.de','fidelity.lu','fidelityinternational.com','blackrock.com','ishares.com','dws.com','morningstar.com','ft.com'];
function allowedUrl(value,hosts){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.some(host=>u.hostname===host||u.hostname.endsWith('.'+host));}catch{return false;}}
function day(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;const d=new Date(value+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value?+d/86400000:NaN;}
function check(ok,message){if(!ok)throw new Error(message);}
export function validateFundManifest(p,{allowPending=false,now=new Date()}={}) {
  check(p?.schema_version===1,'Unsupported manifest version');
  if(allowPending&&p.status==='pending'){check(p.month_end===null&&Array.isArray(p.quotes)&&p.quotes.length===0,'Pending manifest must not contain prices');return;}
  check(p.status==='ready','No complete, verified month package');
  const end=day(p.month_end),date=new Date(end*86400000);
  check(Number.isFinite(end)&&new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()===date.getUTCDate(),'month_end must be the calendar month end');
  check(end<day(now.toISOString().slice(0,10)),'Cannot close the current/future valuation date');
  check(Array.isArray(p.quotes)&&p.quotes.length===4&&new Set(p.quotes.map(q=>q.isin)).size===4,'Exactly four distinct ISINs required');
  for(const q of p.quotes){
    check(Object.hasOwn(currencies,q.isin)&&currencies[q.isin]===q.currency,'ISIN or currency mismatch');
    check(Number.isFinite(q.unit_price)&&q.unit_price>0&&q.unit_price<=10000000,'Invalid NAV');
    const quoted=day(q.quote_date);check(Number.isFinite(quoted)&&quoted<=end&&quoted>=end-7,'Stale or future NAV');
    check(allowedUrl(q.source_url,fundHosts),'Unsupported fund source');
    check(q.corporate_actions_checked===true&&q.corporate_actions==='none','Distribution/split/share-class action requires review');
    if(q.currency==='USD'){
      check(q.fx&&Number.isFinite(q.fx.usd_per_eur)&&q.fx.usd_per_eur>=.5&&q.fx.usd_per_eur<=2.5,'Invalid USD per EUR rate');
      const fxday=day(q.fx.date);check(Number.isFinite(fxday)&&fxday<=quoted&&fxday>=quoted-5,'FX date does not match NAV');
      check(allowedUrl(q.fx.source_url,['ecb.europa.eu','bundesbank.de']),'Unsupported FX source');
    }
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=process.argv[2]||'public/fund-import/latest.json';
  try{validateFundManifest(JSON.parse(await readFile(file,'utf8')),{allowPending:process.argv.includes('--allow-pending')});process.stdout.write('Fund manifest valid\n');}
  catch(error){process.stderr.write(`Fund manifest rejected: ${error.message}\n`);process.exitCode=1;}
}
