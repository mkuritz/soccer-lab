// Live goal chance minutes-left math (scan 12/12). Run: node tests/live_min_left.test.cjs
const fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const m = src.match(/function liveMinLeft\(L\)\{[^\n]*\}/); assert.ok(m, 'liveMinLeft present');
const liveMinLeft = new Function(m[0] + '; return liveMinLeft;')();
const chance = (pre, left) => { const lam = -Math.log(1 - Math.min(0.97, pre)); return 1 - Math.exp(-lam * left / 90); };
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
t('12th minute, first half -> 78 left (was 45)', () => assert.equal(liveMinLeft({ min: 12, period: 1, half: false }), 78));
t('12th minute 52% pre-game -> about 47%, not 30%', () => { const p = chance(0.52, liveMinLeft({ min: 12, period: 1 })); assert.ok(Math.abs(p - 0.47) < 0.01, p); assert.ok(Math.abs(chance(0.52, 45) - 0.307) < 0.01); });
t('kickoff minute 0 -> 90', () => assert.equal(liveMinLeft({ min: 0, period: 1 }), 90));
t('first-half stoppage 45+2 -> 43', () => assert.equal(liveMinLeft({ min: 47, period: 1 }), 43));
t('halftime -> 45', () => assert.equal(liveMinLeft({ min: 45, half: true, period: 1 }), 45));
t('second half 60th -> 30', () => assert.equal(liveMinLeft({ min: 60, period: 2 }), 30));
t('second-half stoppage 90+4 -> 0 (never negative)', () => assert.equal(liveMinLeft({ min: 94, period: 2 }), 0));
t('no clock -> null (strip shows no chance)', () => { assert.equal(liveMinLeft({ min: null }), null); assert.equal(liveMinLeft(null), null); });
t('never above the old value after halftime (2nd half unchanged)', () => { for (let mi = 46; mi <= 100; mi++) assert.equal(liveMinLeft({ min: mi, period: 2 }), Math.max(0, 90 - mi)); });
console.log(n + ' passed');
