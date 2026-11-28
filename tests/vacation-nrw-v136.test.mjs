import test from 'node:test';import assert from 'node:assert/strict';import {nrwHolidays,vacationDays,vacationDaysByYear} from '../app/crm-vacation-model.mjs';
test('NRW 2026 matches the official Landtag holiday calendar, including all movable holidays',()=>{
 assert.deepEqual(nrwHolidays(2026).map(x=>x.day),['2026-01-01','2026-04-03','2026-04-06','2026-05-01','2026-05-14','2026-05-25','2026-06-04','2026-10-03','2026-11-01','2026-12-25','2026-12-26']);
 assert(nrwHolidays(2027).some(x=>x.day==='2027-03-26'&&x.label==='Karfreitag'));assert(nrwHolidays(2027).some(x=>x.day==='2027-05-27'&&x.label==='Fronleichnam'));
});
test('weekends and NRW holidays are excluded once; ordinary weekdays remain countable',()=>{
 assert.equal(vacationDays('2026-04-01','2026-04-10'),6);assert.equal(vacationDays('2026-06-01','2026-06-05'),4);assert.equal(vacationDays('2026-12-21','2026-12-27'),4);
 assert.equal(vacationDays('2026-11-21','2026-11-22'),0);assert.equal(vacationDays('2026-12-24','2026-12-24'),1);assert.equal(vacationDays('2026-12-31','2026-12-31'),1);assert.equal(vacationDays('2026-02-16','2026-02-16'),1);
 assert.equal(vacationDays('2008-05-01','2008-05-01'),0,'Ascension and May Day on one date are not deducted twice');
});
test('year allocation uses the holiday calendar of each year and invalid inputs stay unavailable',()=>{
 assert.deepEqual(vacationDaysByYear('2026-12-31','2027-01-01'),{'2026':1,'2027':0});
 for(const [a,b] of [['','2026-01-01'],['2026-02-29','2026-03-01'],['2026-05-02','2026-05-01'],['0001-01-01','0001-01-03']]){assert.equal(vacationDays(a,b),null);assert.equal(vacationDaysByYear(a,b),null);}
});
