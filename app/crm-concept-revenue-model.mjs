// Keep AE exact even when division by 28 produces a repeating decimal.
const scale=1000000n;
const maxAe=10n**20n;
function fromDecimal(value){
 const [whole,fraction='']=value.split('.');
 return BigInt(whole)*scale+BigInt(fraction.padEnd(6,'0'));
}
function format(amount){
 const fraction=(amount%scale).toString().padStart(6,'0').replace(/0+$/,'');
 return (amount/scale).toString()+(fraction?','+fraction:'');
}
export function revenuePair(ae){
 const exact=fromDecimal(ae);
 return {ae:format(exact),ep:format((exact+14n)/28n),approximate:exact%28n!==0n};
}
export function parseRevenue(unit,text){
 const raw=text.trim();
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{0,6})?$/.test(raw))return null;
 const value=raw.replaceAll('.','').replace(',','.').replace(/\.$/,'').replace(/^0+(?=\d)/,'');
 if(value.split('.')[0].length>14)return null;
 const exact=fromDecimal(value)*(unit==='ep'?28n:1n);
 if(exact>=maxAe)return null;
 const ae=format(exact).replace(',','.');
 return {value,canonicalAe:ae,...revenuePair(ae)};
}

export function shiftRevenuePeriod(day,period,direction){
 const date=new Date(day+'T12:00:00Z');
 if(period==='week')date.setUTCDate(date.getUTCDate()+7*direction);
 else{date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+direction);}
 return date.toISOString().slice(0,10);
}
export function displayPoints(text){
 const [whole,fraction]=text.split(',');
 return new Intl.NumberFormat('de-DE').format(BigInt(whole))+(fraction?','+fraction:'');
}
