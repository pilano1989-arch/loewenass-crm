import test from 'node:test';import assert from 'node:assert/strict';import {ANNUAL_VACATION_DAYS,vacationWeekdays,vacationYears} from '../app/crm-vacation-model.mjs';
test('35 annual days use Monday-Friday inclusive and exclude weekends',()=>{
 assert.equal(ANNUAL_VACATION_DAYS,35);
 for(const [start,end,count] of [['2026-11-16','2026-11-20',5],['2026-11-21','2026-11-22',0],['2026-11-20','2026-11-23',2],['2026-11-20','2026-11-20',1],['2026-11-22','2026-11-22',0]])assert.equal(vacationWeekdays(start,end),count);
});
test('leap days, daylight-saving transitions and calendar-year allocation stay date-based',()=>{
 assert.equal(vacationWeekdays('2028-02-28','2028-03-01'),3);assert.equal(vacationWeekdays('2026-03-27','2026-03-30'),2);assert.equal(vacationWeekdays('2026-10-23','2026-10-26'),2);
 assert.deepEqual(vacationYears('2026-12-31','2027-01-01'),{'2026':1,'2027':1});
 // These are provisional weekdays; the holiday policy has intentionally not been inferred.
 assert.equal(vacationWeekdays('2026-12-31','2027-01-01'),2);
});
test('invalid dates do not produce a zero or a misleading leave balance',()=>{
 for(const [start,end] of [['','2026-11-20'],['2026-02-29','2026-03-01'],['2026-11-20','2026-11-19'],['infinity','infinity'],['0000-01-01','0000-01-02']]){assert.equal(vacationWeekdays(start,end),null);assert.equal(vacationYears(start,end),null);}
});
