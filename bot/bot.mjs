// Runs once an hour from GitHub Actions. Paper trading only: it reads public prices and has no account access.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { step, HOUR } from './engine.mjs';
const at = f => new URL(f, import.meta.url);
const cfg = JSON.parse(readFileSync(at('config.json')));
const KRAKEN = { 'BTC/GBP': 'XBTGBP', 'ETH/GBP': 'ETHGBP', 'SOL/GBP': 'SOLGBP', 'XRP/GBP': 'XRPGBP' }[cfg.pair];
if (!KRAKEN) throw new Error('Unknown pair: ' + cfg.pair);
async function get(url) {
  for (let n = 0; ; n++) try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } catch (e) { if (n === 2) throw new Error(`${new URL(url).host}: ${e.message}`); await new Promise(r => setTimeout(r, 3000)); }
}
async function kraken(path) {
  const j = await get('https://api.kraken.com/0/public/' + path);
  if (j.error?.length) throw new Error('Kraken: ' + j.error.join());
  return Object.entries(j.result).find(([k]) => k !== 'last')[1];
}
const now = Date.now();
const candles = (await kraken(`OHLC?pair=${KRAKEN}&interval=60`))
  .map(r => ({ t: r[0] * 1000, o: +r[1], h: +r[2], l: +r[3], c: +r[4] })).filter(x => x.t + HOUR <= now);
let quote;
try {
  const { data } = await get('https://revx.revolut.com/api/1.0/public/order-book/' + cfg.pair.replace('/', '-'));
  quote = { ask: Math.min(...data.asks.map(x => +x.p)), bid: Math.max(...data.bids.map(x => +x.p)), source: 'Revolut X' };
  if (!Number.isFinite(quote.ask) || !Number.isFinite(quote.bid)) throw new Error('empty order book');
} catch (e) {
  console.log('Revolut X unavailable, using Kraken:', e.message);
  const t = await kraken('Ticker?pair=' + KRAKEN);
  quote = { ask: +t.a[0], bid: +t.b[0], source: 'Kraken' };
}
const old = existsSync(at('state.json')) ? JSON.parse(readFileSync(at('state.json'))) : null;
const s = step(old, cfg, candles, quote, now);
writeFileSync(at('state.json'), JSON.stringify(s) + '\n');
console.log(`£${s.value.toFixed(2)} vs holding £${s.holdValue.toFixed(2)}, ${s.units ? 'in the market' : 'in cash'}, ${s.trades.length} orders, prices from ${s.source}`);
