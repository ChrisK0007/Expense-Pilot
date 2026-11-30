"""Network-dependent format check. No user/expense data, credentials or raw bodies."""
import json
import sys
from currency_rates import fetch,rba_rows,ECB_URL,RBA_URL

failed=False
for provider in ('rba','ecb'):
    try:
        if provider=='rba':
            points=rba_rows(fetch(RBA_URL),'USD')
            assert points, 'No daily USD observations parsed'
        else:
            values=json.loads(fetch(ECB_URL+'?base=usd&quotes=aud&date=2025-01-07'))
            assert isinstance(values,list) and values, 'No provider rows'
            assert all(r['base'].upper()=='USD' and r['quote'].upper()=='AUD' and float(r['rate'])>0 for r in values)
        print(provider+': live provider format passed')
    except Exception as exc:
        failed=True
        print(provider+': live check unavailable or format mismatch ('+type(exc).__name__+')')
sys.exit(1 if failed else 0)
