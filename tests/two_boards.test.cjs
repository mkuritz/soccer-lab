// Unit checks for two-boards.js (pure helpers): board split, filters, grouping, changes feed. Run: node tests/two_boards.test.cjs
const TB = require('../two-boards.js'); const assert = require('assert'); let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const NOW = Date.parse('2026-12-10T20:00:00Z'), iso = m => new Date(NOW + m * 60000).toISOString();
const hist = (res) => ({ state: 'final', sc: [1, 2], cats: { goal: [{ res }] } });

t('not kicked off -> Upcoming board', () => { const s = TB.statusOf({ time: iso(30) }, null, NOW); assert.equal(s.k, 'pre'); assert.equal(s.board, 'up'); });
t('kicked off, no feed, under 130 min -> Live', () => { const s = TB.statusOf({ time: iso(-60) }, null, NOW); assert.equal(s.k, 'live'); assert.equal(s.board, 'live'); });
t('kicked off, no feed, over 130 min -> full time, grading', () => { const s = TB.statusOf({ time: iso(-200) }, null, NOW); assert.equal(s.k, 'final'); assert.match(s.label, /grading/); });
t('feed in-progress -> Live; stale feed -> final', () => {
  assert.equal(TB.statusOf({ time: iso(-40) }, { state: 'in', status: "40'", a: 0, h: 1 }, NOW).k, 'live');
  assert.equal(TB.statusOf({ time: iso(-400) }, { state: 'in', a: 0, h: 1 }, NOW).k, 'final');
});
t('feed post -> final with score', () => { const s = TB.statusOf({ time: iso(-150) }, { state: 'post', a: 2, h: 1 }, NOW); assert.equal(s.k, 'final'); assert.equal(s.sc, '2-1'); });
t('saved final with graded rows -> Graded; without -> final', () => {
  assert.equal(TB.statusOf({ time: iso(-300), hist: hist('hit') }, null, NOW).k, 'graded');
  assert.equal(TB.statusOf({ time: iso(-300), hist: hist(null) }, null, NOW).k, 'final');
});
t('every match lands on exactly one board', () => {
  [-500, -200, -129, -60, -1, 0, 1, 60, 3000].forEach(m => { const s = TB.statusOf({ time: iso(m) }, null, NOW); assert.ok(s.board === 'up' || s.board === 'live'); assert.equal(s.board === "up", m >= 0); });
});
t('universe: one entry per match id, history wins', () => {
  const u = TB.universe({ a: { games: [{ id: 1, away: 'X', home: 'Y', time: iso(-10) }, { id: 2, away: 'P', home: 'Q', time: iso(9) }] } }, { '2026-12-10': { matches: { k: { id: 1, lg: 'a', away: 'X', home: 'Y', time: iso(-10), state: 'final' }, z: { id: 3, state: 'nobox' } } } });
  assert.equal(u.length, 2); assert.ok(u.find(g => g.id === '1').hist);
});
t('groupByDate: Upcoming by date asc, Live & Results newest first, Live before Final before Graded', () => {
  const L = (id, d, k, m) => ({ id, day: d, st: { k }, time: iso(m) });
  const up = TB.groupByDate([L('a', '2026-12-12', 'pre', 5), L('b', '2026-12-11', 'pre', 9), L('c', '2026-12-11', 'pre', 2)], 'up');
  assert.deepEqual(up.map(g => g.day), ['2026-12-11', '2026-12-12']); assert.deepEqual(up[0].games.map(g => g.id), ['c', 'b']);
  const lv = TB.groupByDate([L('a', '2026-12-09', 'graded', -9), L('b', '2026-12-10', 'graded', -8), L('c', '2026-12-10', 'live', -7), L('d', '2026-12-10', 'final', -6)], 'live');
  assert.deepEqual(lv.map(g => g.day), ['2026-12-10', '2026-12-09']); assert.deepEqual(lv[0].games.map(g => g.id), ['c', 'd', 'b']);
});
t('filters: competition, status, team search, Highlighted-only', () => {
  const g = { id: '7', lg: 'x', away: 'ARS', home: 'CHE', st: { k: 'live' } }, F = o => Object.assign({ comp: 'all', cat: 'goal', q: '', status: 'all', hl: false }, o);
  assert.ok(TB.gameOk(g, F({}), {})); assert.ok(!TB.gameOk(g, F({ comp: 'y' }), {})); assert.ok(!TB.gameOk(g, F({ status: 'graded' }), {}));
  assert.ok(TB.gameOk(g, F({ q: 'arsenal' }), { names: { ARS: 'Arsenal' } })); assert.ok(!TB.gameOk(g, F({ q: 'spurs' }), { names: {} }));
  assert.ok(TB.gameOk(g, F({ q: 'saka' }), { blob: { 7: 'bukayo saka' } })); assert.ok(!TB.gameOk(g, F({ hl: true }), { hlGames: {} })); assert.ok(TB.gameOk(g, F({ hl: true }), { hlGames: { 7: 1 } }));
  assert.ok(TB.rowOk({ aid: '5', name: 'Bukayo Saka', team: 'ARS', opp: 'CHE' }, F({ hl: true }), { hl: { '5|goal': 1 }, cat: 'goal', lg: 'x' }));
  assert.ok(!TB.rowOk({ aid: '6', name: 'Other', team: 'ARS', opp: 'CHE' }, F({ hl: true }), { hl: { '5|goal': 1 }, cat: 'goal', lg: 'x' }));
});
t('Highlighted set only keeps highlighted/recommended soccer plays', () => {
  const log = [{ sport: 'soccer', id: 'a', ref: { rec: 'x~11~Anytime Goal~1' } }, { sport: 'soccer', id: 'b', ref: { rec: 'x~12~Shots on Target~1' } }, { sport: 'nba', id: 'c', ref: { rec: 'x~13~Anytime Goal~1' } }].map(o => JSON.stringify(o)).join('\n');
  const s = TB.hlSet(log, { a: { tier: 'highlighted' }, b: { tier: 'watch' }, c: { tier: 'highlighted' } });
  assert.deepEqual(Object.keys(s), ['11|goal']);
});
t('filter state saves, loads, resets (board kept)', () => {
  const mem = {}, st = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } };
  const f = TB.loadF(st); assert.equal(TB.dirty(f), false); f.comp = 'x'; f.board = 'live'; f.hl = true; TB.saveF(f, st);
  const g = TB.loadF(st); assert.equal(g.comp, 'x'); assert.ok(TB.dirty(g)); TB.resetF(g); assert.equal(g.comp, 'all'); assert.equal(g.board, 'live'); assert.equal(TB.dirty(g), false);
});
t('changes: moves, new and removed are grouped by player and read in plain English', () => {
  const ch = { items: [{ k: 'dn', lg: 'a', c: 'goal', aid: 1, nm: 'P', g: 'g1', a: 5, b: 12, w: ['Grade A- to B+'], at: 't' }, { k: 'dn', lg: 'a', c: 'ast', aid: 1, nm: 'P', g: 'g1', a: 7, b: 9, w: ['Grade A- to B+'], at: 't' }, { k: 'drop', lg: 'a', c: 'goal', aid: 2, nm: 'Q', g: 'g1', a: 3, w: ['Kicked off: now under Live & Results'], at: 't' }, { k: 'new', lg: 'a', c: 'goal', aid: 3, nm: 'R', g: 'g2', b: 4, w: [], at: 't' }] };
  const gr = TB.chgGroups(ch, it => it.g === 'g1'); assert.equal(gr.dn.length, 1); assert.equal(gr.dn[0].cs.length, 2); assert.equal(gr.drop.length, 1); assert.equal(gr['new'].length, 0);
  const l = TB.chgLine(gr.dn[0]); assert.equal(l.ranks, 'down 7 to #12'); assert.deepEqual(l.why, ['Grade A- to B+']);
  assert.equal(TB.chgGroups(null).up.length, 0);
});
console.log(n + ' passed');
