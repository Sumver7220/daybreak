import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyMrs, mrAge, type RawMr } from '../src/sources/gitlab.ts';
import { at } from './helpers.ts';

const NOW = at('2026-12-17 08:40');
const BASELINE = '2026-12-16T01:00:00.000Z'; // 12/16 09:00
const opts = { me: 'me', baseline: BASELINE, botBranchPrefix: 'renovate/', now: NOW };

function mr(p: Partial<RawMr>): RawMr {
  return {
    project: 'demo-front', title: '假的 MR', url: 'https://example.test/mr/1', sourceBranch: 'feat/x',
    createdAt: '2026-12-16T02:00:00.000Z', author: 'me', approvedBy: [], iApproved: false,
    pipelineStatus: null, notes: [], ...p,
  };
}
const note = (author: string, createdAt: string, system = false) => ({ author, createdAt, system });

test('[M-01] 等你 review：我尚未 approve 的，排除 依賴升版 MR', () => {
  const r = classifyMrs({ reviewMrs: [
    mr({ author: 'amy', url: 'u1' }),
    mr({ author: 'amy', url: 'u2', iApproved: true }),
    mr({ author: 'bot', url: 'u3', sourceBranch: 'renovate/' }),
  ], myMrs: [] }, opts);
  assert.deepEqual(r.review.map((x) => x.url), ['u1']);
  assert.equal(r.review[0].level, 'review');
  assert.equal(r.review[0].note, null);
});

test('[M-04][M-06] 未核准且 pipeline 失敗、沒有新留言：不列，算等核准', () => {
  const r = classifyMrs({ reviewMrs: [], myMrs: [mr({ pipelineStatus: 'failed' })] }, opts);
  assert.equal(r.mine.length, 0);
  assert.equal(r.waitingApproval, 1);
});

test('[M-04] 已核准且 pipeline 失敗：紅點', () => {
  const r = classifyMrs({ reviewMrs: [], myMrs: [mr({ approvedBy: ['amy'], pipelineStatus: 'failed' })] }, opts);
  assert.equal(r.mine[0].level, 'failed');
  assert.equal(r.mine[0].note, '已核准，但 pipeline 失敗');
  assert.equal(r.waitingApproval, 0);
});

test('[M-05] 已核准失敗又有新留言：只列一筆，以紅點為準', () => {
  const r = classifyMrs({ reviewMrs: [], myMrs: [mr({
    approvedBy: ['amy'], pipelineStatus: 'failed', notes: [note('amy', '2026-12-16T05:00:00.000Z')],
  })] }, opts);
  assert.equal(r.mine.length, 1);
  assert.equal(r.mine[0].level, 'failed');
});

test('[M-03] 新留言：別人的、非系統、晚於基準與我最後一則留言', () => {
  const r = classifyMrs({ reviewMrs: [], myMrs: [
    mr({ url: 'a', notes: [note('amy', '2026-12-16T05:00:00.000Z'), note('bob', '2026-12-16T06:00:00.000Z')] }),
    mr({ url: 'b', notes: [note('me', '2026-12-16T05:00:00.000Z')] }),
    mr({ url: 'c', notes: [note('amy', '2026-12-15T05:00:00.000Z')] }),
    mr({ url: 'd', notes: [note('amy', '2026-12-16T05:00:00.000Z'), note('me', '2026-12-16T06:00:00.000Z')] }),
    mr({ url: 'e', notes: [note('amy', '2026-12-16T05:00:00.000Z', true)] }),
  ] }, opts);
  assert.deepEqual(r.mine.map((x) => [x.url, x.level, x.note]), [['a', 'comment', '2 則新留言']]);
  assert.equal(r.waitingApproval, 4);
});

test('[M-06] 依賴升版 MR：不論出現在哪個清單都只算數量、不重複', () => {
  const dep = mr({ author: 'bot', url: 'dep1', sourceBranch: 'renovate/' });
  const r = classifyMrs({ reviewMrs: [dep, mr({ author: 'bot', url: 'dep2', sourceBranch: 'renovate/-2' })], myMrs: [dep] }, opts);
  assert.equal(r.botMrs, 2);
  assert.equal(r.review.length, 0);
  assert.equal(r.mine.length, 0);
  assert.equal(r.waitingApproval, 0);
});

test('[M-07] 件數＝等你 review＋你發的', () => {
  const r = classifyMrs({
    reviewMrs: [mr({ author: 'amy', url: 'r1' }), mr({ author: 'amy', url: 'r2' })],
    myMrs: [mr({ url: 'm1', approvedBy: ['amy'], pipelineStatus: 'failed' }), mr({ url: 'm2' })],
  }, opts);
  assert.equal(r.count, 3);
});

test('[M-08] 經過時間：今天中午前建立寫今早、其他寫小時或天', () => {
  assert.equal(mrAge('2026-12-17T00:10:00.000Z', at('2026-12-17 10:00')), '今早');
  assert.equal(mrAge('2026-12-17T05:00:00.000Z', at('2026-12-17 18:00')), '5 小時');
  assert.equal(mrAge('2026-12-16T09:00:00.000Z', at('2026-12-17 08:40')), '15 小時');
  assert.equal(mrAge('2026-12-14T01:00:00.000Z', NOW), '3 天');
  assert.equal(mrAge('2026-12-17T08:30:00.000Z', at('2026-12-17 16:50')), '1 小時');
});
