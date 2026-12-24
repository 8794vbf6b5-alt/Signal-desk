// Compares candle lengths over two separate years. Public prices only.
import { writeFileSync } from 'node:fs';
import { rules, atr } from '../bot/engine.mjs';
export const COST = .0014, MULT = 2, MIN = 6e4, DAY = 864e5;
export function group(b, m) { const S = m * MIN, out = []; let x = null;
  for (const c of b) { const t = Math.floor(c.t / S) * S; if (!x || x.t !== t) out.push(x = { t, o: c.o, h: c.h, l: c.l, c: c.c }); else { x.h = Math.max(x.h, c.h); x.l = Math.min(x.l, c.l); x.c = c.c; } } return out; }
// Same trading logic as the app; from/to are candle positions
export function run(b, R, A, cost, from, to) { let cash = 1, pos = null, want = null, stop = 0, peak = 1, dd = 0; const tr = [];
  const exit = p => { cash = pos.u * p * (1 - cost); tr.push(cash / pos.s - 1); pos = null; };
  for (let i = from; i < to; i++) { const x = b[i]; let st = false;
    if (want === 'buy') pos = { s: cash, u: cash * (1 - cost) / x.o };
    if (want === 'sell' && pos) exit(x.o);
    want = null;
    if (pos && x.l <= stop) { exit(Math.min(x.o, stop)); st = true; }
    if (pos && R.sell(i)) want = 'sell'; else if (!pos && !st && R.buy(i)) { want = 'buy'; stop = x.c - MULT * A[i]; }
    const e = pos ? pos.u * x.c : cash; peak = Math.max(peak, e); dd = Math.max(dd, 1 - e / peak); }
  if (pos) exit(b[to - 1].c);
  return { ret: cash - 1, tr, dd }; }
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
export const tstat = a => { if (a.length < 3) return 0; const m = mean(a), v = a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1); return m / Math.sqrt(v / a.length); };
async function load(sym, a, z) { const starts = []; for (let t = a; t < z; t += 1000 * MIN) starts.push(t); const got = new Array(starts.length); let k = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (k < starts.length) { const i = k++; for (let n = 0; ; n++) try {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1m&limit=1000&startTime=${starts[i]}&endTime=${Math.min(z, starts[i] + 1000 * MIN) - 1}`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status); got[i] = (await r.json()).map(c => ({ t: c[0], o: +c[1], h: +c[2], l: +c[3], c: +c[4] })); break;
  } catch (e) { if (n > 5) throw e; await new Promise(r => setTimeout(r, 3000 * (n + 1))); } } }));
  return got.flat(); }
if (process.argv[2] === 'go') {
  const end = Math.floor(Date.now() / DAY) * DAY, mid = end - 365 * DAY, start = end - 730 * DAY, out = { start, mid, end, cost: COST, rows: [], hold: {}, count: {} };
  for (const coin of ['BTC', 'ETH', 'SOL', 'XRP']) {
    const base = await load(coin + 'USDT', start - 70 * DAY, end); out.count[coin] = base.length;
    for (const m of [1, 5, 15, 30, 60, 240, 1440]) { const b = group(base, m), A = atr(b, 14), at = t => { const i = b.findIndex(x => x.t >= t); return i < 0 ? b.length : i; }, I = [at(start), at(mid), at(end)];
      if (m === 1440) out.hold[coin] = [0, 1].map(y => b[I[y + 1] - 1].c / b[I[y]].o * (1 - COST) ** 2 - 1);
      for (const rule of ['trend', 'dip', 'break']) { const R = rules(b, rule), y = [0, 1].map(k => run(b, R, A, COST, I[k], I[k + 1])), g = [0, 1].map(k => run(b, R, A, 0, I[k], I[k + 1])), all = [...y[0].tr, ...y[1].tr], ga = [...g[0].tr, ...g[1].tr];
        out.rows.push({ coin, m, rule, y1: y[0].ret, y2: y[1].ret, n: all.length, win: all.filter(x => x > 0).length / (all.length || 1), gross: mean(ga), net: mean(all), t: tstat(all), dd: Math.max(y[0].dd, y[1].dd) }); } }
    console.log(coin, base.length); }
  writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(out)); }
