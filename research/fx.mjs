import { readFileSync, writeFileSync } from 'node:fs';
import { rules, atr } from '../bot/engine.mjs';
import { run, group, tstat } from './test.mjs';
const DAY = 864e5, end = Math.floor(Date.now() / DAY) * DAY, cuts = [end - 730 * DAY, end - 365 * DAY, end];
const COST = .0001, avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1), out = { cuts, cost: COST, rows: [], hold: {}, count: {} };
for (const pair of ['GBPUSD', 'EURUSD', 'EURGBP', 'USDJPY']) {
  const up = readFileSync(`/tmp/${pair}.csv`, 'utf8').split('\n').map(s => { const [t, o, h, l, c] = s.split(',').map(Number); return { t: t * 1000, o, h, l, c }; });
  out.count[pair] = up.length;
  // betting on a fall is the same as buying the pair turned upside down
  const down = up.map(x => ({ t: x.t, o: 1 / x.o, h: 1 / x.l, l: 1 / x.h, c: 1 / x.c }));
  for (const [dir, base] of [['up', up], ['down', down]]) for (const m of [1, 5, 15, 30, 60, 240, 1440]) {
    const b = group(base, m), A = atr(b, 14), I = cuts.map(t => { const i = b.findIndex(x => x.t >= t); return i < 0 ? b.length : i; });
    if (m === 1440 && dir === 'up') out.hold[pair] = [0, 1].map(k => b[I[k + 1] - 1].c / b[I[k]].o - 1);
    for (const rule of ['trend', 'dip', 'break']) { const R = rules(b, rule), y = [0, 1].map(k => run(b, R, A, COST, I[k], I[k + 1])), g = [0, 1].map(k => run(b, R, A, 0, I[k], I[k + 1]));
      const all = [...y[0].tr, ...y[1].tr];
      out.rows.push({ pair, dir, m, rule, y1: y[0].ret, y2: y[1].ret, g1: g[0].ret, g2: g[1].ret, n: all.length, gross: avg([...g[0].tr, ...g[1].tr]), net: avg(all), t: tstat(all), dd: Math.max(y[0].dd, y[1].dd) }); } } }
writeFileSync(new URL('fx-results.json', import.meta.url), JSON.stringify(out));
