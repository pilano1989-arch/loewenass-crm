// Calendar-date arithmetic; NRW holiday list checked against FTG NRW §2 on 2026-11-16.
// Gregorian Easter: integer algorithm documented by the U.S. Naval Observatory.
export const ANNUAL_VACATION_DAYS=35;
const DAY=86400000;
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.slice(0,4)==='0000')return null;
 const d=new Date(value+'T00:00:00.000Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?d:null;
}
export function vacationWeekdays(start,end){
 const first=date(start),last=date(end);if(!first||!last||last<first)return null;
 const n=Math.round((last-first)/DAY)+1,weekday=(first.getUTCDay()+6)%7;
 let count=Math.floor(n/7)*5;for(let i=0;i<n%7;i++)if((weekday+i)%7<5)count++;
 return count;
}
export function vacationYears(start,end){
 if(vacationWeekdays(start,end)===null)return null;
 const result={};for(let y=Number(start.slice(0,4));y<=Number(end.slice(0,4));y++){
  const year=String(y).padStart(4,'0');result[year]=vacationWeekdays(start>year+'-01-01'?start:year+'-01-01',end<year+'-12-31'?end:year+'-12-31');
 }return result;
}
export function nrwHolidays(year){
 if(!Number.isInteger(year)||year<1583||year>9999)return null;
 const div=(a,b)=>Math.trunc(a/b),c=div(year,100),n=year%19,k=div(c-17,25);
 let i=c-div(c,4)-div(c-k,3)+19*n+15;i%=30;i-=div(i,28)*(1-div(i,28)*div(29,i+1)*div(21-n,11));
 const j=(year+div(year,4)+i+2-c+div(c,4))%7,l=i-j,month=3+div(l+40,44),day=l+28-31*div(month,4);
 const prefix=String(year).padStart(4,'0'),easter=new Date(prefix+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')+'T00:00:00Z');
 const holidays=new Map(),add=(d,label)=>holidays.set(d,holidays.has(d)?holidays.get(d)+' · '+label:label);
 for(const [suffix,label] of [['01-01','Neujahr'],['05-01','Tag der Arbeit'],['10-03','Tag der Deutschen Einheit'],['11-01','Allerheiligen'],['12-25','1. Weihnachtstag'],['12-26','2. Weihnachtstag']])add(prefix+'-'+suffix,label);
 for(const [offset,label] of [[-2,'Karfreitag'],[1,'Ostermontag'],[39,'Christi Himmelfahrt'],[50,'Pfingstmontag'],[60,'Fronleichnam']])add(new Date(easter.getTime()+offset*DAY).toISOString().slice(0,10),label);
 return [...holidays].sort(([a],[b])=>a.localeCompare(b)).map(([day,label])=>({day,label}));
}
export function vacationDays(start,end){
 let count=vacationWeekdays(start,end);if(count===null||Number(start.slice(0,4))<1583)return null;
 for(let year=Number(start.slice(0,4));year<=Number(end.slice(0,4));year++)for(const h of nrwHolidays(year)){
  if(h.day>=start&&h.day<=end&&date(h.day).getUTCDay()%6!==0)count--;
 }return count;
}
export function vacationDaysByYear(start,end){
 if(vacationDays(start,end)===null)return null;
 const result={};for(let y=Number(start.slice(0,4));y<=Number(end.slice(0,4));y++){
  const year=String(y).padStart(4,'0');result[year]=vacationDays(start>year+'-01-01'?start:year+'-01-01',end<year+'-12-31'?end:year+'-12-31');
 }return result;
}
