import json
import unittest
from datetime import date,timedelta
from unittest.mock import patch
import test_app as base
from app import app,db
import currency_conversion

class ConversionTest(unittest.TestCase):
    setUp=base.AppTest.setUp
    call=base.AppTest.call
    login=base.AppTest.login

    def preview(self,**kw):
        return self.call(self.owner,'currency/quote',dict(currency='USD',original_amount='10',effective_date='2026-10-08',date_basis='Incurred before payment',method='manual',manual_rate='1.5625',bank_aud='16',source_note='Statement',**kw))

    def expense_data(self,q):
        return dict(date='2026-10-08',merchant='Currency fixture',amount=str(q['aud_cents']/100),scope='business',percent=100,category='Other',status='review',fx_quote_id=q['id'],fx_confirmed=True)

    def test_frozen_roundtrip_correction_history_permissions_and_export(self):
        q=self.preview().json;data=self.expense_data(q)
        saved=self.call(self.owner,'expenses',data);self.assertEqual(saved.status_code,200,saved.json);eid=saved.json['id']
        row=next(e for e in self.owner.get('/api/expenses').json if e['id']==eid)
        snapshot=json.loads(row['fx_json']);self.assertEqual((snapshot['aud_cents'],snapshot['bank_aud_cents']),(1563,1600))
        plain={k:v for k,v in data.items() if not k.startswith('fx_')}
        self.assertEqual(self.call(self.owner,f'expenses/{eid}',dict(plain,notes='Unrelated edit'),'PUT').status_code,200)
        self.assertEqual(self.call(self.owner,f'expenses/{eid}',dict(plain,amount='17'),'PUT').status_code,409)
        self.assertEqual(self.call(self.owner,f'expenses/{eid}',data,'PUT').status_code,400)
        self.assertEqual(self.call(self.owner,f'expenses/{eid}',dict(data,fx_correction_reason='Reviewed source'),'PUT').status_code,200)
        history=self.owner.get(f'/api/expenses/{eid}/currency-history').json;self.assertEqual(len(history),1)
        self.assertIn('USD',self.owner.get('/api/export').data.decode())
        self.assertEqual(self.call(self.agent,'currency/quote',{}).status_code,403)
        self.assertEqual(self.owner.get('/api/expenses/999999/currency-history').status_code,404)
        # Legacy employee logins are intentionally disabled. Move this synthetic
        # preview to another account to exercise the account-bound lookup itself.
        with app.app_context():
            other=db().execute("SELECT id FROM users WHERE email='agent@example.test'").fetchone()[0]
            db().execute('UPDATE fx_quotes SET user_id=? WHERE id=?',(other,q['id']));db().commit()
        self.assertEqual(self.call(self.owner,'expenses',data).status_code,409)

    def test_review_future_tampering_and_real_correction(self):
        q=self.preview().json;data=self.expense_data(q)
        self.assertEqual(self.call(self.owner,'expenses',dict(data,fx_confirmed=False)).status_code,400)
        self.assertEqual(self.call(self.owner,'expenses',dict(data,amount='99')).status_code,409)
        eid=self.call(self.owner,'expenses',data).json['id']
        new=self.call(self.owner,'currency/quote',dict(currency='USD',original_amount='10',effective_date='2026-10-08',date_basis='Payment',method='bank',bank_aud='16',source_note='Final statement')).json
        corrected=dict(self.expense_data(new),fx_correction_reason='Final bank charge')
        self.assertEqual(self.call(self.owner,f'expenses/{eid}',corrected,'PUT').status_code,200)
        history=self.owner.get(f'/api/expenses/{eid}/currency-history').json;self.assertEqual(len(history),2)
        self.assertEqual(json.loads(history[-1]['before_json'])['aud_cents'],1563)
        future=(currency_conversion.today()+timedelta(days=10)).isoformat()
        estimate=self.call(self.owner,'currency/quote',dict(currency='USD',original_amount='10',effective_date=future,date_basis='Future budget only',method='manual',manual_rate='1.6',source_note='Budget assumption')).json
        self.assertEqual(estimate['state'],'estimate')
        self.assertEqual(self.call(self.owner,'expenses',dict(self.expense_data(estimate),date=future)).status_code,400)
        with patch('workspace_time.today',return_value=date(2026,10,7)):
            self.assertEqual(self.call(self.owner,'expenses',data).status_code,400)

    def test_receipt_filing_retains_conversion_and_aud_legacy(self):
        from io import BytesIO
        from PIL import Image
        b=BytesIO();Image.new('RGB',(10,10)).save(b,format='PNG');b.seek(0)
        token=self.owner.get('/api/session').json['csrf']
        r=self.owner.post('/api/receipts',data={'file':(b,'fx.png')},headers={'X-CSRF-Token':token})
        self.assertEqual(r.status_code,200,r.json)
        q=self.preview().json;data=self.expense_data(q)
        filed=self.call(self.owner,'receipts/'+str(r.json['id'])+'/expense',data)
        self.assertEqual(filed.status_code,200,filed.json)
        row=next(e for e in self.owner.get('/api/expenses').json if e['id']==filed.json['id'])
        self.assertEqual(json.loads(row['fx_json'])['currency'],'USD')
        legacy=self.call(self.owner,'expenses',{k:v for k,v in data.items() if not k.startswith('fx_')})
        self.assertEqual(legacy.status_code,200,legacy.json)
