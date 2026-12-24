import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { step, rules, HOUR, WARM } from './engine.mjs';
const cfg = { mode: 'paper', pair: 'BTC/GBP', rule: 'trend', pot: 100, lossCutoffPercent: 20, stopMultiple: 2, feePercent: .09, slippagePercent: .05 };
let seed = 11; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
const make = (n, vol, drift = 0) => { let p = 37000; return Array.from({ length: n }, (_, i) => { const o = p; p *= 1 + drift + R() * vol; return { t: i * HOUR, o, c: p, h: Math.max(o, p) * 1.001, l: Math.min(o, p) * .999 }; }); };
const q = c => ({ bid: c * .9999, ask: c * 1.0001, source: 't' });
const play = (b, c, skip = () => false) => { let s = null; for (let i = 80; i < b.length; i++) if (!skip(i)) s = step(s, c, b.slice(0, i + 1), q(b[i].c), b[i].t + HOUR + 4e5); return s; };
const b = make(900, .02);
let trades = 0;
for (const rule of ['trend', 'dip', 'break']) {
  const s = play(b, { ...cfg, rule, lossCutoffPercent: 99 }); trades += s.trades.length;
  s.trades.forEach((t, i) => assert.equal(t.side, i % 2 ? 'sell' : 'buy'));
  // the account equals the pot compounded by each finished trade
  const eq = s.trades.filter(t => t.side === 'sell').reduce((a, t) => a * (1 + t.result), 100);
  assert.ok(Math.abs((s.units ? s.cost : s.cash) - eq) < 1e-6);
  const again = step(s, { ...cfg, rule, lossCutoffPercent: 99 }, b, q(b.at(-1).c), b.at(-1).t + HOUR + 9e5);
  assert.equal(again.trades.length, s.trades.length, 'rerunning the same hour must not trade twice');
  play(b, { ...cfg, rule }, i => i % 7 === 3);
}
assert.ok(trades > 20);
const crash = play(make(900, .03, -.003), { ...cfg, rule: 'dip' });
assert.ok(crash.halted && !crash.units); const n = crash.trades.length;
assert.ok(crash.value > 70, 'cut-off left ' + crash.value);
assert.throws(() => step(null, { ...cfg, mode: 'live' }, b, q(b.at(-1).c), b.at(-1).t + HOUR));
assert.throws(() => step(null, cfg, b, q(b.at(-1).c), b.at(-1).t + 9 * HOUR), /out of date/);
// the app and the bot must agree on every signal
const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const part = src.slice(src.indexOf('/* indicators */'), src.indexOf('/* one engine'));
const app = new Function(part + 'return rules')();
for (const r of ['trend', 'dip', 'break']) { const x = app(b, r), y = rules(b, r); for (let i = WARM; i < b.length; i++) { assert.equal(x.buy(i), y.buy(i)); assert.equal(x.sell(i), y.sell(i)); } }
console.log('All checks passed,', trades, 'test orders');
