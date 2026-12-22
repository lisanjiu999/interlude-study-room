import test from 'node:test';
import assert from 'node:assert/strict';
import {activityLevel,dayKey,journalReview} from '../src/journal-review.js';

test('the activity calendar starts Monday and puts sessions on their end day',()=>{
  const now=new Date(2026,11,9,12);
  const review=journalReview([
    {kind:'focus',ended:new Date(2026,11,8,10).getTime(),ms:4200000,tasks:[{done:true}]},
    {kind:'free',ended:new Date(2026,11,7,10).getTime(),ms:1200000},
    {kind:'break',ended:new Date(2026,11,8,11).getTime(),ms:300000},
    {kind:'focus',ended:new Date(2026,11,6,10).getTime(),ms:5700000},
    {kind:'focus',ended:new Date(2026,11,10,10).getTime(),ms:9000000},
  ],now);
  assert.equal(review.weeks.length,13);
  assert.equal(dayKey(review.weeks[0][0].date),dayKey(new Date(2026,8,14)));
  assert.equal(dayKey(review.weeks.at(-1)[0].date),dayKey(new Date(2026,11,7)));
  assert.equal(review.days.get('2026-12-08').ms,4200000);
  assert.equal(review.days.get('2026-12-08').sessions,1);
  assert.equal(review.days.get('2026-12-08').done,1);
  assert.equal(review.week.ms,5400000);
  assert.equal(review.week.done,1);
  assert.equal(review.days.get('2026-12-10').ms,0);
});

test('activity level increases with focused time and ignores break time',()=>{
  assert.deepEqual([0,1,24,25,49,50,89,90].map(minutes=>activityLevel(minutes*60000)),[0,1,1,2,2,3,3,4]);
  const review=journalReview([
    {kind:'break',ended:new Date(2026,11,9,11).getTime(),ms:8*3600000},
  ],new Date(2026,11,9,12));
  assert.equal(review.days.get('2026-12-09').ms,0);
  assert.equal(review.days.get('2026-12-09').sessions,0);
});

test('the journal preserves older imported records outside the visible calendar',()=>{
  const record={id:'archive',kind:'focus',started:0,ended:new Date(2025,0,1).getTime(),ms:300000};
  const review=journalReview([record],new Date(2026,11,9,12));
  assert.equal(review.records.length,1);
  assert.equal(review.days.has('2025-01-01'),false);
});
