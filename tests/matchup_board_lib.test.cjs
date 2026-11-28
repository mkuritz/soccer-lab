// node tests/matchup_board_lib.test.cjs : pure-helper tests for the Soccer Hub Matchup Board (no DOM, no network)
const assert = require('assert'), MB = require('../matchup-board-lib.js');
const NOW = new Date('2026-11-28T18:00:00Z').getTime();
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };

t('etDay buckets by America/New_York', () => { assert.strictEqual(MB.etDay('2026-11-29T03:30:00Z'), '2026-11-28'); assert.strictEqual(MB.etDay('2026-11-29T05:30:00Z'), '2026-11-29'); });

t('matchStatus: fixture feed wins (live, FT, not started)', () => {
  assert.deepStrictEqual(MB.matchStatus({ state: 'in', status: "43'", home: { score: '1' }, away: { score: '2' } }, { time: '2026-11-28T17:30:00Z' }, NOW), { k: 'live', label: "Live 43' 2-1" });
  assert.deepStrictEqual(MB.matchStatus({ state: 'post', home: { score: '3' }, away: { score: '0' } }, { time: '2026-11-28T14:00:00Z' }, NOW), { k: 'ft', label: 'FT 0-3' });
  assert.strictEqual(MB.matchStatus({ state: 'pre' }, { time: '2026-11-28T19:30:00Z' }, NOW).k, 'pre');
});
t('matchStatus: stale feed never leaves a finished match on Live', () => {
  const stale = { state: 'in', status: "49'", home: { score: '1' }, away: { score: '2' } };
  assert.deepStrictEqual(MB.matchStatus(stale, { state: 'final', time: '2026-11-28T17:30:00Z' }, NOW), { k: 'ft', label: 'FT 2-1' });
  assert.strictEqual(MB.matchStatus(stale, { state: 'started', time: '2026-11-28T10:00:00Z' }, NOW).k, 'ft');
  assert.strictEqual(MB.matchStatus({ state: 'pre' }, { state: 'started', time: '2026-11-28T10:00:00Z' }, NOW).k, 'ft');
});
t('matchStatus: without a feed, final history = FT, recent kickoff = live, old kickoff = FT', () => {
  assert.strictEqual(MB.matchStatus(null, { state: 'final', time: '2026-11-28T17:30:00Z' }, NOW).k, 'ft');
  assert.strictEqual(MB.matchStatus(null, { state: 'started', time: '2026-11-28T17:30:00Z' }, NOW).k, 'live');
  assert.strictEqual(MB.matchStatus(null, { state: 'started', time: '2026-11-28T10:00:00Z' }, NOW).k, 'ft');
});
t('rowBadge: recorded result wins, else Live, else Grading (box-score lag)', () => {
  assert.strictEqual(MB.rowBadge({ res: 'hit' }, { k: 'ft' }).label, 'Hit'); assert.strictEqual(MB.rowBadge({ res: 'miss' }, { k: 'live' }).label, 'Miss');
  assert.strictEqual(MB.rowBadge({ res: 'void' }, { k: 'ft' }).label, 'Void');
  assert.strictEqual(MB.rowBadge({}, { k: 'live' }).label, 'Live'); assert.deepStrictEqual(MB.rowBadge({}, { k: 'ft' }), { k: 'pend', label: 'Grading' });
});
t('dayList unions upcoming days with saved history days for that competition only', () => {
  const games = [{ time: '2026-11-29T12:00:00Z' }, { time: '2026-11-28T17:30:00Z' }];
  const tally = { '2026-11-27': { 'eng.1': {} }, '2026-11-26': { 'esp.1': {} }, '2026-11-28': { 'eng.1': {} } };
  assert.deepStrictEqual(MB.dayList(games, tally, 'eng.1'), ['2026-11-27', '2026-11-28', '2026-11-29']);
  assert.deepStrictEqual(MB.dayList([], {}, 'eng.1'), []);
});
const tally = { '2026-11-27': { 'eng.1': { goal: { 'A': [2, 1, 0, 0], 'B+': [0, 3, 1, 0] } } }, '2026-11-28': { 'eng.1': { goal: { 'A': [1, 1, 0, 2], F: [0, 0, 4, 0] }, shots: { A: [9, 9, 9, 9] } }, 'esp.1': { goal: { A: [5, 0, 0, 0] } } } };
t('counters: per grade, all saved days', () => {
  const r = MB.counters(tally, 'eng.1', 'goal', 'all', '2026-11-28'), by = Object.fromEntries(r.cells.map(c => [c.grade, c]));
  assert.strictEqual(r.cells.length, 12); assert.deepStrictEqual([by.A.hit, by.A.miss, by.A.pending, by.A.pct], [3, 2, 2, 60]);
  assert.deepStrictEqual([by['B+'].hit, by['B+'].miss, by['B+'].void, by['B+'].pct], [0, 3, 1, 0]); assert.strictEqual(by.F.pct, null); assert.strictEqual(by.F.void, 4);
  assert.deepStrictEqual([r.total.hit, r.total.miss, r.total.void, r.total.pending, r.total.pct], [3, 5, 5, 2, 38]);   // other league/market excluded
});
t('counters: this-day scope', () => {
  const r = MB.counters(tally, 'eng.1', 'goal', 'day', '2026-11-28'); assert.deepStrictEqual([r.total.hit, r.total.miss, r.total.void, r.total.pending], [1, 1, 4, 2]);
  assert.deepStrictEqual(MB.counters({}, 'eng.1', 'goal', 'all').total, { grade: 'All', hit: 0, miss: 0, void: 0, pending: 0, total: 0, pct: null });
});
const doc = { matches: {
  a: { id: 'a', lg: 'eng.1', time: '2026-11-28T17:30:00Z', state: 'started', cats: { goal: [{ name: 'X', g10: 5, grade: 'B' }, { name: 'Y', g10: 9.9, grade: 'A+' }] } },
  b: { id: 'b', lg: 'eng.1', time: '2026-11-28T15:00:00Z', state: 'final', cats: { goal: [{ name: 'Z', g10: 9.9, grade: 'A+' }] } },
  c: { id: 'c', lg: 'esp.1', time: '2026-11-28T15:00:00Z', state: 'final', cats: { goal: [{ name: 'Other', g10: 10, grade: 'A+' }] } },
  d: { id: 'd', lg: 'eng.1', time: '2026-11-28T15:00:00Z', state: 'nobox', cats: { goal: [{ name: 'Gone', g10: 10, grade: 'A+' }] } } } };
t('frozenRows: this league + market only, nobox hidden, best frozen grade first, ties keep earlier kickoff first, grades untouched', () => {
  const r = MB.frozenRows(doc, 'eng.1', 'goal'); assert.deepStrictEqual(r.map(x => x.name), ['Z', 'Y', 'X']); assert.deepStrictEqual(r.map(x => x.grade), ['A+', 'A+', 'B']); assert.strictEqual(r[0]._m.id, 'b');
  assert.deepStrictEqual(MB.frozenRows(null, 'eng.1', 'goal'), []); assert.deepStrictEqual(MB.frozenRows(doc, 'eng.1', 'saves'), []);
});
t('dayMatches: started from history + upcoming from the board for the day, in kickoff order', () => {
  const games = [{ id: 'a', time: '2026-11-28T17:30:00Z', home: 'H', away: 'A' }, { id: 'u', time: '2026-11-28T22:00:00Z', home: 'H2', away: 'A2' }, { id: 'nextday', time: '2026-11-29T12:00:00Z', home: 'H3', away: 'A3' }];
  const r = MB.dayMatches(doc, games, 'eng.1', '2026-11-28', NOW); assert.deepStrictEqual(r.map(x => x.id), ['b', 'a', 'u']); assert.strictEqual(r[2].hist, null);
});
console.log(n + ' passed');
