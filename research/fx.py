# Free Dukascopy hourly bid prices, one file per month, saved as CSV for fx.mjs
import lzma, struct, sys, time, datetime as D, urllib.request
months = [(y, m) for y in (2024, 2025, 2026) for m in range(1, 13) if (2024, 7) <= (y, m) <= (2026, 11)]
def month(pair, y, m):
    u = f'https://datafeed.dukascopy.com/datafeed/{pair}/{y}/{m-1:02d}/BID_candles_hour_1.bi5'; err = None
    for n in range(6):
        try: raw = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read(); break
        except Exception as e: err = e; time.sleep(3 * 2 ** n)
    else: sys.exit(f'{u}: {err}')
    k = 1e3 if 'JPY' in pair else 1e5; t0 = int(D.datetime(y, m, 1, tzinfo=D.timezone.utc).timestamp())
    return [(t0 + s, o / k, h / k, l / k, c / k) for s, o, c, l, h, v in struct.iter_unpack('>5if', lzma.decompress(raw)) if v > 0]
for pair in ['GBPUSD', 'EURUSD', 'EURGBP', 'USDJPY']:
    rows = []
    for y, m in months: rows += month(pair, y, m); time.sleep(.5)
    bad = sum(not (r[3] <= min(r[1], r[4]) and r[2] >= max(r[1], r[4])) for r in rows)
    print(pair, len(rows), 'hours, bad rows', bad, rows[0], rows[-1], flush=True)
    if bad: sys.exit('Prices do not line up')
    open(f'/tmp/{pair}.csv', 'w').write('\n'.join('%d,%.6g,%.6g,%.6g,%.6g' % r for r in rows))
