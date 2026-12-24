// Tests the app's rules on forex, in both directions, with free Yahoo Finance prices
import { writeFileSync } from 'node:fs';
import { rules, atr } from '../bot/engine.mjs';
import { run, group, tstat } from './test.mjs';
const DAY = 864e5, COST = .0001, avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const out = { cost: COST, rows: [], hold: {}, info: [] };
async function get(pair, interval, range) {
  for (let n = 0; ; n++) try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${pair}=X?interval=${interval}&range=${range}`, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const x = (await r.json()).chart.result[0], q = x.indicators.quote[0];
    const raw = x.timestamp.map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] })).filter(c => [c.o, c.h, c.l, c.c].every(v => v > 0));
    const ok = raw.filter((c, i) => c.h / c.l < 1.04 && (!i || Math.abs(c.c / raw[i - 1].c - 1) < .04)).map(c => ({ ...c, h: Math.max(c.o, c.h, c.l, c.c), l: Math.min(c.o, c.h, c.l, c.c) }));
    return { ok, dropped: raw.length - ok.length };
  } catch (e) { if (n > 3) throw new Error(`${pair} ${interval}: ${e.message}`); await new Promise(r => setTimeout(r, 5000 * (n + 1))); }
}
for (const pair of ['GBPUSD', 'EURUSD', 'EURGBP', 'USDJPY'])
  for (const [interval, range, sizes, warmDays] of [['5m', '60d', [5, 15], 3], ['60m', '730d', [60, 240], 16], ['1d', '5y', [1440], 0]]) {
    const { ok: up, dropped } = await get(pair, interval, range); await new Promise(r => setTimeout(r, 1500));
    const end = up.at(-1).t + 1, first = interval === '1d' ? end - 730 * DAY : up[0].t + warmDays * DAY, cuts = [first, (first + end) / 2, end];
    out.info.push({ pair, interval, candles: up.length, dropped, from: new Date(first).toISOString().slice(0, 10), to: new Date(end).toISOString().slice(0, 10) });
    const down = up.map(x => ({ t: x.t, o: 1 / x.o, h: 1 / x.l, l: 1 / x.h, c: 1 / x.c })); // betting on a fall
    for (const [dir, base] of [['up', up], ['down', down]]) for (const m of sizes) {
      const b = m === 1440 ? base : group(base, m), A = atr(b, 14), I = cuts.map(t => { const i = b.findIndex(x => x.t >= t); return i < 0 ? b.length : i; });
      if (I[0] < 50) throw new Error('Warm-up too short ' + pair + m + ' ' + I[0]);
      if (m === 1440 && dir === 'up') out.hold[pair] = [0, 1].map(k => b[I[k + 1] - 1].c / b[I[k]].o - 1);
      for (const rule of ['trend', 'dip', 'break']) {
        const R = rules(b, rule), y = [0, 1].map(k => run(b, R, A, COST, I[k], I[k + 1])), g = [0, 1].map(k => run(b, R, A, 0, I[k], I[k + 1])), all = [...y[0].tr, ...y[1].tr];
        out.rows.push({ pair, dir, m, rule, y1: y[0].ret, y2: y[1].ret, g1: g[0].ret, g2: g[1].ret, n: all.length, gross: avg([...g[0].tr, ...g[1].tr]), net: avg(all), t: tstat(all), dd: Math.max(y[0].dd, y[1].dd) });
      } } }
writeFileSync(new URL('fx-results.json', import.meta.url), JSON.stringify(out));
