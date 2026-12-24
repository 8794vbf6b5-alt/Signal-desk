# Free Dukascopy one-minute bid prices, saved as CSV for fx.mjs
import lzma, struct, sys, time, datetime as D, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
end = D.datetime.now(D.timezone.utc).date(); days = [end - D.timedelta(n) for n in range(800, 0, -1)]
days = [d for d in days if d.weekday() != 5]
def day(pair, d):
    u = f'https://datafeed.dukascopy.com/datafeed/{pair}/{d.year}/{d.month-1:02d}/{d.day:02d}/BID_candles_min_1.bi5'
    for n in range(7):
        try:
            raw = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30).read(); break
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 ** n)
        except Exception: time.sleep(2 ** n)
    else: return None
    if not raw: return []
    b = lzma.decompress(raw); k = 1e3 if 'JPY' in pair else 1e5; t0 = int(D.datetime(d.year, d.month, d.day, tzinfo=D.timezone.utc).timestamp())
    return [(t0 + s, o / k, h / k, l / k, c / k) for s, o, c, l, h, v in struct.iter_unpack('>5if', b) if v > 0]
for pair in ['GBPUSD', 'EURUSD', 'EURGBP', 'USDJPY']:
    with ThreadPoolExecutor(6) as ex: got = list(ex.map(lambda d: day(pair, d), days))
    miss = sum(g is None for g in got); rows = [r for g in got if g for r in g]
    print(pair, len(rows), 'minutes, days missing', miss, 'of', len(days), rows[-1] if rows else '', flush=True)
    if miss > 25: sys.exit('Too many missing days')
    open(f'/tmp/{pair}.csv', 'w').write('\n'.join('%d,%.6g,%.6g,%.6g,%.6g' % r for r in rows))
