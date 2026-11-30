"""Fixed public sources, bounded reads and decimal arithmetic. No expense data sent."""
import csv
import io
import json
import re
import time
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from urllib.request import Request, build_opener, HTTPRedirectHandler

RBA_URL = 'https://www.rba.gov.au/statistics/tables/csv/f11.1-data.csv'
ECB_URL = 'https://api.frankfurter.dev/v2/providers/ecb/rates'
MAX_BYTES = 4_000_000

class Unavailable(ValueError):
    pass

def number(value, limit=Decimal('1000000000')):
    if isinstance(value, bool) or len(str(value)) > 60:
        raise ValueError('Enter a valid decimal amount or rate.')
    try:
        n = Decimal(str(value))
    except InvalidOperation:
        raise ValueError('Enter a valid decimal amount or rate.') from None
    if not n.is_finite() or abs(n) > limit or not -100 <= n.as_tuple().exponent <= 9:
        raise ValueError('Amount or rate is outside the supported range.')
    return n

def cents(amount, rate):
    return int((number(amount) * number(rate) * 100).quantize(Decimal('1'), rounding=ROUND_HALF_UP))

def iso(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        raise ValueError('Enter a valid conversion date.')
    return date.fromisoformat(value)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Unavailable('Rate provider redirected; use a manual rate.')

def fetch(url):
    # URLs are assembled exclusively from constants and validated currency/date values.
    with build_opener(NoRedirect()).open(Request(url, headers={'User-Agent':'Expense-Pilot currency reference (+https://github.com/ChrisK0007/Expense-Pilot)'}), timeout=8) as r:
        raw = r.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise Unavailable('Rate response too large.')
    return raw.decode('utf-8-sig')

def cached(c, key, url, ttl):
    row = c.execute('SELECT fetched_at,data FROM fx_cache WHERE cache_key=?', (key,)).fetchone()
    now = int(time.time())
    if row and now-row[0] < ttl:
        return row[1], False
    try:
        data = fetch(url)
    except (OSError, ValueError):
        if row:
            return row[1], True
        raise Unavailable('Reference rates unavailable. Enter a documented manual rate or AUD bank amount.') from None
    c.execute('INSERT INTO fx_cache VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET fetched_at=excluded.fetched_at,data=excluded.data', (key, now, data))
    return data, False

def rba_rows(raw, currency):
    rows = list(csv.reader(io.StringIO(raw)))
    header = next((r for r in rows if r and r[0].strip() == 'Series ID'), None)
    if not header or 'FXR'+currency not in header:
        raise Unavailable('Currency not covered by the RBA daily dataset.')
    i = header.index('FXR'+currency)
    frequency = next((r for r in rows if r and r[0].strip() == 'Frequency'), None)
    if not frequency or i >= len(frequency) or frequency[i].strip().lower() != 'daily':
        raise Unavailable('RBA series is not identified as daily.')
    result = []
    for row in rows:
        if len(row) <= i or not row[i].strip():
            continue
        observed = None
        for fmt in ('%d-%b-%Y', '%d/%m/%Y', '%Y-%m-%d'):
            try:
                observed = datetime.strptime(row[0], fmt).date()
                break
            except ValueError:
                pass
        if observed is not None:
            value = number(row[i])
            if value <= 0:
                continue
            result.append((observed, Decimal(1)/value, str(value)))
    return result

def reference(c, currency, effective, today):
    target = min(effective, today)
    # The current RBA daily CSV covers 2023 onward. Earlier dates use the named ECB provider.
    candidates = []
    if target >= date(2023, 1, 1):
        candidates.append(('rba', RBA_URL, 'rba:f11.1', 3600))
    url = ECB_URL+'?base='+currency.lower()+'&quotes=aud&date='+target.isoformat()
    candidates.append(('ecb', url, 'ecb:'+currency+':'+target.isoformat(), 3600 if target == today else 86400))
    for provider, url, key, ttl in candidates:
        try:
            raw, outage = cached(c, key, url, ttl)
            if provider == 'rba':
                points = rba_rows(raw, currency)
            else:
                data = json.loads(raw, parse_float=Decimal)
                if not isinstance(data, list):
                    raise Unavailable('Unexpected provider response.')
                points = [(iso(r['date']), number(r['rate']), str(r['rate'])) for r in data
                          if isinstance(r,dict) and isinstance(r.get('base'),str) and isinstance(r.get('quote'),str)
                          and r['base'].upper() == currency and r['quote'].upper() == 'AUD' and number(r['rate']) > 0]
            points = [p for p in points if p[0] <= target and (target-p[0]).days <= 7]
            if not points:
                raise Unavailable('No sufficiently recent observation for this date.')
            observed, rate, source_rate = max(points, key=lambda p:p[0])
            state = 'estimate' if effective > today else 'provisional' if effective == today and observed < today else 'prior_observation' if observed < effective else 'observed'
            return dict(rate=str(rate), observation_date=observed.isoformat(), state=state,
                        provider=provider, dataset='F11.1 / FXR'+currency if provider=='rba' else 'ECB daily reference rates',
                        source_url=RBA_URL if provider=='rba' else ECB_URL, source_rate=source_rate,
                        source_orientation='foreign_per_AUD' if provider=='rba' else 'AUD_per_foreign',
                        cache_outage=outage, attribution=('Source: Reserve Bank of Australia ' if provider=='rba' else 'Source: European Central Bank via Frankfurter ')+str(observed.year))
        except (ValueError, KeyError, TypeError):
            continue
    raise Unavailable('No supported daily reference rate within seven days. Use a documented manual rate; no conversion was guessed.')
