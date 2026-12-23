import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDate, isTime, milestonesOk, splitList } from '../scripts/configure.ts';
import { fetchMrInputs } from '../src/sources/gitlab.ts';

test('設定精靈：時間、日期、清單格式', () => {
  assert.ok(isTime('09:40')); assert.ok(!isTime('9:40')); assert.ok(!isTime('24:00'));
  assert.ok(isDate('2027-01-04')); assert.ok(!isDate('2027-02-30')); assert.ok(!isDate('1/4'));
  assert.deepEqual(splitList('~/a, ~/b，~/c,'), ['~/a', '~/b', '~/c']);
});

test('設定精靈：時程三段要依序且不重疊', () => {
  assert.ok(milestonesOk(['2027-01-01', '2027-01-10', '2027-01-11', '2027-01-15', '2027-01-16', '2027-01-16']));
  assert.ok(!milestonesOk(['2027-01-01', '2027-01-10', '2027-01-10', '2027-01-15', '2027-01-16', '2027-01-17']));
});

test('沒設定 GitLab 帳號時不發查詢', async () => {
  await assert.rejects(fetchMrInputs(async () => { throw new Error('不該呼叫'); }, '', 'deps/'), /NO_GITLAB_USER/);
});
