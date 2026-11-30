import json
import sqlite3
import unittest
from datetime import date
from unittest.mock import patch
import currency_rates as rates
import currency_conversion as conversion

CSV='Title,USD\nFrequency,Daily\nSeries ID,FXRUSD\n08-Oct-2026,0.625\n09-Oct-2026,0.64\n'

class CurrencyRatesTest(unittest.TestCase):
    def setUp(self):
        clock=patch.object(conversion,'today',return_value=date(2026,11,30))
        clock.start();self.addCleanup(clock.stop)
        self.c=sqlite3.connect(':memory:')
        self.c.execute('CREATE TABLE fx_cache(cache_key TEXT PRIMARY KEY,fetched_at INTEGER,data TEXT)')

    def test_rba_orientation_observation_and_rounding(self):
        with patch.object(rates,'fetch',return_value=CSV):
            r=rates.reference(self.c,'USD',date(2026,10,11),date(2026,11,30))
        self.assertEqual(r['observation_date'],'2026-10-09')
        self.assertEqual(r['state'],'prior_observation')
        self.assertEqual(rates.cents('10',r['rate']),1563)
        self.assertEqual(rates.cents('-10',r['rate']),-1563)
        self.assertEqual(r['source_orientation'],'foreign_per_AUD')

    def test_cache_outage_and_stale_rejection(self):
        with patch.object(rates,'fetch',return_value=CSV):
            rates.reference(self.c,'USD',date(2026,10,9),date(2026,11,30))
        self.c.execute('UPDATE fx_cache SET fetched_at=0')
        with patch.object(rates,'fetch',side_effect=OSError()):
            r=rates.reference(self.c,'USD',date(2026,10,9),date(2026,11,30))
            self.assertTrue(r['cache_outage'])
            with self.assertRaises(rates.Unavailable):
                rates.reference(self.c,'USD',date(2026,11,30),date(2026,11,30))

    def test_named_ecb_fallback_and_invalid_responses(self):
        response=json.dumps([dict(date='2026-10-08',base='USD',quote='AUD',rate=1.5)])
        with patch.object(rates,'fetch',side_effect=[OSError(),response]) as fetch:
            r=rates.reference(self.c,'USD',date(2026,10,8),date(2026,11,30))
        self.assertEqual(r['provider'],'ecb')
        self.assertIn('/providers/ecb/',fetch.call_args[0][0])
        self.assertNotIn('amount',fetch.call_args[0][0])
        for malformed in ('[null]', '["unavailable"]', '[{"base":null,"quote":"AUD"}]'):
            self.c.execute('DELETE FROM fx_cache')
            with patch.object(rates,'fetch',side_effect=[OSError(),malformed]):
                with self.assertRaises(rates.Unavailable):
                    rates.reference(self.c,'USD',date(2026,10,8),date(2026,11,30))

    def test_today_provisional_future_estimate_and_no_future_observation(self):
        with patch.object(rates,'fetch',return_value=CSV):
            self.assertEqual(rates.reference(self.c,'USD',date(2026,10,10),date(2026,10,10))['state'],'provisional')
            self.assertEqual(rates.reference(self.c,'USD',date(2026,10,20),date(2026,10,10))['state'],'estimate')
            self.assertEqual(rates.reference(self.c,'USD',date(2026,10,8),date(2026,10,10))['observation_date'],'2026-10-08')

    def test_manual_bank_aud_default_and_invalid_numbers(self):
        data=dict(currency='USD',original_amount='10',effective_date='2026-10-08',date_basis='Incurred date',method='manual',manual_rate='1.5625',bank_aud='16',source_note='Statement')
        q=conversion.quote(self.c,data)
        self.assertEqual((q['aud_cents'],q['bank_aud_cents']),(1563,1600))
        self.assertEqual(conversion.quote(self.c,dict(data,method='bank'))['aud_cents'],1600)
        self.assertEqual(conversion.quote(self.c,dict(data,currency='AUD'))['aud_cents'],1000)
        for value in ('NaN','Infinity',True,'1e1000'):
            with self.assertRaises(ValueError): conversion.quote(self.c,dict(data,original_amount=value))
        with self.assertRaises(ValueError): conversion.quote(self.c,dict(data,currency='../../'))
        with self.assertRaises(ValueError): conversion.quote(self.c,dict(data,effective_date='2026-02-29'))
