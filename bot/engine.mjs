// Trading rules and paper-account logic. No network access, so it can be tested on its own.
export const HOUR = 3600e3, WARM = 50;
const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map(v => e += k * (v - e)); };
const wilder = (a, n) => { let e = a[0]; return a.map(v => e += (v - e) / n); };
const rsi = (c, n) => {
  const d = c.map((v, i) => i ? v - c[i - 1] : 0);
  const u = wilder(d.map(v => Math.max(v, 0)), n), w = wilder(d.map(v => Math.max(-v, 0)), n);
  return u.map((v, i) => v + w[i] ? 100 * v / (v + w[i]) : 50);
};
export const atr = (b, n) => wilder(b.map((x, i) => i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l), n);
const ext = (b, i, n, k, f) => { let v = b[i - n][k]; for (let j = i - n; j < i; j++) v = f(v, b[j][k]); return v; };

// Same rules as index.html
export function rules(b, name) {
  const c = b.map(x => x.c);
  if (name === 'trend') {
    const f = ema(c, 9), s = ema(c, 21), t = ema(c, 50);
    return { buy: i => f[i] > s[i] && f[i - 1] <= s[i - 1] && c[i] > t[i], sell: i => f[i] < s[i] && f[i - 1] >= s[i - 1] };
  }
  if (name === 'dip') { const x = rsi(c, 14); return { buy: i => x[i] > 30 && x[i - 1] <= 30, sell: i => x[i] >= 60 }; }
  if (name === 'break') return { buy: i => c[i] > ext(b, i, 20, 'h', Math.max), sell: i => c[i] < ext(b, i, 10, 'l', Math.min) };
  throw new Error('Unknown rule: ' + name);
}

const iso = t => new Date(t).toISOString();
const key = c => [c.mode, c.pair, c.rule, c.pot, c.stopMultiple].join('|');

export function fresh(cfg, candles, quote, now) {
  const k = 1 - (cfg.feePercent + cfg.slippagePercent) / 100;
  return { key: key(cfg), mode: 'paper', pair: cfg.pair, rule: cfg.rule, pot: cfg.pot, started: iso(now), lastCandle: candles.at(-1).t,
    cash: cfg.pot, units: 0, cost: 0, entry: 0, stop: 0, halted: false, holdUnits: cfg.pot * k / quote.ask, trades: [], history: [] };
}

/* candles: closed hourly candles, oldest first. quote: {bid, ask, source}. Returns the new state. */
export function step(old, cfg, candles, quote, now) {
  if (cfg.mode !== 'paper') throw new Error('Only paper mode exists. This bot cannot place real orders.');
  if (candles.length < WARM + 10) throw new Error('Not enough candles');
  if (now - candles.at(-1).t > 3 * HOUR) throw new Error('Candles are out of date');
  if (!(quote.bid > 0 && quote.ask >= quote.bid)) throw new Error('Bad quote');
  if (Math.abs(quote.bid / candles.at(-1).c - 1) > .15) throw new Error('Quote and candles disagree');
  const s = old && old.key === key(cfg) ? structuredClone(old) : fresh(cfg, candles, quote, now);
  const k = 1 - (cfg.feePercent + cfg.slippagePercent) / 100;
  const sell = (price, why) => {
    const got = s.units * price * k;
    s.trades.push({ side: 'sell', time: iso(now), price, why, result: got / s.cost - 1 });
    s.cash += got; s.units = 0; s.stop = 0;
  };
  const R = rules(candles, s.rule), last = candles.length - 1;
  // Catch up on every candle since the last run, in case GitHub skipped some
  for (let i = Math.max(WARM, candles.findIndex(x => x.t > s.lastCandle)); i <= last && candles[i].t > s.lastCandle; i++) {
    if (!s.units) continue;
    if (candles[i].l <= s.stop) sell(Math.min(candles[i].o, s.stop), 'Price hit the stop.');
    else if (R.sell(i)) sell(quote.bid, 'The rule said sell.');
  }
  if (s.units && quote.bid <= s.stop) sell(quote.bid, 'Price hit the stop.');
  const worth = () => s.cash + s.units * quote.bid * k;
  if (!s.halted && worth() <= s.pot * (1 - cfg.lossCutoffPercent / 100)) {
    if (s.units) sell(quote.bid, 'Loss cut-off reached.');
    s.halted = true;
  }
  // Buy only on the newest candle, once, and never after the cut-off
  const isNew = candles[last].t > s.lastCandle, soldNow = s.trades.at(-1)?.time === iso(now);
  if (isNew && !s.halted && !s.units && !soldNow && R.buy(last)) {
    const stop = candles[last].c - cfg.stopMultiple * atr(candles, 14)[last];
    if (quote.ask > stop && s.cash > 0) {
      s.cost = s.cash; s.units = s.cash * k / quote.ask; s.cash = 0; s.entry = quote.ask; s.stop = stop;
      s.trades.push({ side: 'buy', time: iso(now), price: quote.ask, why: 'The rule said buy.' });
    }
  }
  s.lastCandle = candles[last].t;
  s.checked = iso(now); s.price = quote.bid; s.source = quote.source;
  s.value = worth(); s.holdValue = s.holdUnits * quote.bid * k;
  s.history.push([now, +s.value.toFixed(2), +s.holdValue.toFixed(2)]);
  s.history = s.history.slice(-2200);
  return s;
}
