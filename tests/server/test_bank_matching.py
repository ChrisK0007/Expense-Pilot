"""Automatic receipt matching and atomic historical matching, using a fake feed."""
import json
import unittest
from unittest.mock import patch
import test_pocketsmith as feeds
from test_pocketsmith import FakeClient, purchase, TODAY
import test_receipts as receipts
from app import app, db
from bank_matching import same_merchant


class MatchingTests(unittest.TestCase):
    setUp=feeds.FeedTest.setUp
    login=feeds.FeedTest.login
    call=feeds.FeedTest.call
    expense=feeds.FeedTest.expense
    connect=feeds.FeedTest.connect
    sync=feeds.FeedTest.sync
    ledger=feeds.FeedTest.ledger
    upload=receipts.ReceiptTest.upload

    def ready(self):
        self.connect();self.assertEqual(self.sync().status_code,200)
        return self.upload().json['id']

    def data(self,**updates):
        d=dict(date=TODAY,merchant='PocketSmith cafe',amount=12.50,scope='personal',work_percent=0,business_percent=0,category='Other',status='ready');d.update(updates);return d

    def test_disabled_banks_skip_receipt_matching_until_reenabled(self):
        rid=self.ready()
        transaction=self.ledger()[0]
        preview=f'receipts/{rid}/bank-matches'
        self.assertEqual(self.call(self.owner,preview,self.data()).json['status'],'matched')
        self.assertFalse(self.call(self.owner,'features',{'banks':False},'PUT').json['banks'])
        self.addCleanup(self.call,self.owner,'features',{'banks':True},'PUT')
        # A tab left open before the switch may still submit its old selection.
        stale=self.data(bank_choice=str(transaction['id']),bank_version=transaction['version']-1)
        with patch('bank_matching.suggestions',side_effect=AssertionError('Unexpected lookup')):
            self.assertEqual(self.call(self.owner,preview,stale).json,{'status':'none','candidates':[]})
            result=self.call(self.owner,f'receipts/{rid}/expense',stale)
        self.assertEqual(result.status_code,200,result.json)
        expense=self.owner.get('/api/expenses').json[0]
        self.assertIsNone(expense['account_id'])
        self.assertFalse(expense['bank_match_excluded'])
        self.assertIsNone(self.ledger()[0]['expense_id'])
        self.assertEqual(self.sync().json['matched'],0)
        self.assertIsNone(self.ledger()[0]['expense_id'])
        self.assertTrue(self.call(self.owner,'features',{'banks':True},'PUT').json['banks'])
        self.assertEqual(self.sync().json['matched'],1)
        self.assertEqual(self.ledger()[0]['expense_id'],expense['id'])
        self.call(self.owner,'features',{'banks':False},'PUT')
        self.assertEqual(self.ledger()[0]['expense_id'],expense['id'])

    def test_hidden_receipts_do_not_make_ambiguous_manual_matches_unique(self):
        rid=self.ready()
        self.call(self.owner,'features',{'banks':False},'PUT')
        self.addCleanup(self.call,self.owner,'features',{'banks':True},'PUT')
        self.expense(self.owner,**self.data())
        result=self.call(self.owner,f'receipts/{rid}/expense',self.data())
        self.assertEqual(result.status_code,200,result.json)
        self.assertEqual(len(self.owner.get('/api/expenses').json),2)
        manual=self.expense(self.owner,**self.data(merchant='Other shop',amount=35)).json['id']
        FakeClient.transactions=[purchase(),dict(purchase(902),payee='Other shop',amount=-35)]
        self.assertEqual(self.sync().json['matched'],1)
        links={t['payee']:t['expense_id'] for t in self.ledger()}
        self.assertEqual(links,{'PocketSmith cafe':None,'Other shop':manual})

    def test_match_at_filing_and_fallback_only_when_no_match(self):
        rid=self.ready();preview=self.call(self.owner,f'receipts/{rid}/bank-matches',self.data()).json
        self.assertEqual(preview['status'],'matched');self.assertIsNone(self.ledger()[0]['expense_id'])
        result=self.call(self.owner,f'receipts/{rid}/expense',self.data());self.assertEqual(result.status_code,200,result.json)
        e=self.owner.get('/api/expenses').json[0];self.assertEqual(e['account_id'],self.aid);self.assertEqual(self.ledger()[0]['expense_id'],e['id'])
        rid2=self.upload(color='red').json['id']
        self.assertEqual(self.call(self.owner,f'receipts/{rid2}/expense',self.data()).status_code,409)
        missed=self.call(self.owner,f'receipts/{rid2}/expense',self.data(merchant='Unrelated supplier',amount=30));self.assertEqual(missed.status_code,200,missed.json)
        self.assertIsNone(next(e for e in self.owner.get('/api/expenses').json if e['id']==missed.json['id'])['account_id'])

    def test_linked_or_manual_existing_expense_gets_original_without_duplicate(self):
        rid=self.ready();e=self.expense(self.owner,**self.data()).json['id']
        # A pre-existing manual/CSV expense gets reused and linked.
        result=self.call(self.owner,f'receipts/{rid}/expense',self.data());self.assertEqual(result.status_code,200,result.json)
        self.assertEqual(result.json['id'],e);self.assertEqual(len(self.owner.get('/api/expenses').json),1)
        self.assertEqual(self.ledger()[0]['expense_id'],e)

    def test_ambiguous_pending_ignored_foreign_and_explicit_cash(self):
        rid=self.ready()
        with app.app_context():
            db().execute("UPDATE bank_transactions SET source_status='pending'");db().commit()
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/bank-matches',self.data()).json['status'],'none')
        with app.app_context():
            db().execute("UPDATE bank_transactions SET source_status='posted',state='ignored'");db().commit()
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/bank-matches',self.data()).json['status'],'none')
        with app.app_context():
            db().execute("UPDATE bank_transactions SET state='review',currency='USD'");db().commit()
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/bank-matches',self.data()).json['status'],'none')
        with app.app_context():
            db().execute("UPDATE bank_transactions SET currency='AUD'");db().commit()
        FakeClient.transactions=[purchase(),purchase(902)];self.assertEqual(self.sync().status_code,200)
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/bank-matches',self.data()).json['status'],'review')
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/expense',self.data()).status_code,409)
        saved=self.call(self.owner,f'receipts/{rid}/expense',self.data(bank_choice='cash'));self.assertEqual(saved.status_code,200,saved.json)
        e=self.owner.get('/api/expenses').json[0];self.assertIsNone(e['account_id']);self.assertEqual(e['bank_match_excluded'],1)
        self.assertEqual(self.owner.get('/api/bank-matches/previous').json['checked'],0)

    def test_previous_matches_are_bidirectionally_unique_and_revalidated_atomically(self):
        self.ready();eid=self.expense(self.owner,**self.data()).json['id']
        plan=self.owner.get('/api/bank-matches/previous').json
        self.assertEqual(len(plan['matches']),1)
        with app.app_context():
            db().execute('UPDATE expenses SET amount_cents=999 WHERE id=?',(eid,));db().commit()
        self.assertEqual(self.call(self.owner,'bank-matches/previous',plan).status_code,409)
        self.assertIsNone(self.ledger()[0]['expense_id'])
        with app.app_context():
            db().execute('UPDATE expenses SET amount_cents=1250 WHERE id=?',(eid,));db().commit()
        other=self.expense(self.owner,**self.data()).json['id']
        plan=self.owner.get('/api/bank-matches/previous').json;self.assertEqual(plan['matches'],[]);self.assertEqual(plan['ambiguous'],2)
        self.call(self.owner,'expenses/'+str(other),{},'DELETE')
        plan=self.owner.get('/api/bank-matches/previous').json
        self.assertEqual(self.call(self.agent,'bank-matches/previous',plan).status_code,403)
        self.assertEqual(self.call(self.owner,'bank-matches/previous',plan).json['matched'],1)
        self.assertEqual(self.ledger()[0]['expense_id'],eid)
        self.assertEqual(self.call(self.owner,'bank-matches/previous',plan).status_code,409)
        self.assertEqual(self.owner.get('/api/bank-matches/previous').json['checked'],0)

    def test_home_office_bill_is_classified_and_matched_in_same_transaction(self):
        rid=self.ready();d=self.data(document_kind='home_office',home_office_kind='internet',personally_paid=True)
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/expense',{**d,'personally_paid':False}).status_code,400)
        with patch('home_office.history',side_effect=RuntimeError('injected failure')):
            with self.assertRaises(RuntimeError):self.call(self.owner,f'receipts/{rid}/expense',d)
        self.assertEqual(self.owner.get('/api/expenses').json,[]);self.assertIsNone(self.ledger()[0]['expense_id'])
        result=self.call(self.owner,f'receipts/{rid}/expense',d);self.assertEqual(result.status_code,200,result.json)
        e=self.owner.get('/api/expenses').json[0]
        self.assertEqual(e['work_percent']+e['business_percent'],0);self.assertEqual(e['account_id'],self.aid)
        with app.app_context():self.assertEqual(db().execute('SELECT kind FROM home_office_costs WHERE expense_id=?',(e['id'],)).fetchone()[0],'internet')

    def test_changed_linked_expense_and_stale_selected_transaction_are_rejected(self):
        rid=self.ready();t=self.ledger()[0]
        result=self.call(self.owner,f'receipts/{rid}/expense',self.data(bank_choice=str(t['id']),bank_version=t['version']-1))
        self.assertEqual(result.status_code,409);self.assertEqual(self.owner.get('/api/expenses').json,[])
        eid=self.expense(self.owner,**self.data()).json['id']
        self.assertEqual(self.call(self.owner,'bank-transactions/'+str(t['id']),{'action':'link','version':t['version'],'expense_id':eid}).status_code,200)
        with app.app_context():
            db().execute('UPDATE expenses SET amount_cents=999 WHERE id=?',(eid,));db().commit()
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/bank-matches',self.data()).json['status'],'review')
        self.assertEqual(self.call(self.owner,f'receipts/{rid}/expense',self.data()).status_code,409)
        self.assertIsNone(self.owner.get('/api/expenses').json[0]['receipt_id'])

    def test_fx_reference_bank_override_preserves_receipt_allocation_and_history(self):
        FakeClient.transactions=[{**purchase(), 'amount':-16}, {**purchase(902), 'amount':-16}]
        rid=self.ready()
        original=dict(currency='USD',original_amount='10',effective_date=TODAY,
                      date_basis='Incurred date reviewed',method='reference',bank_aud='16')
        reference=dict(rate='1.5625',provider='rba',dataset='Synthetic RBA fixture',
                       observation_date=TODAY,state='observed',attribution='Synthetic reference')
        with patch('currency_conversion.reference',return_value=reference):
            response=self.call(self.owner,'currency/quote',original)
        self.assertEqual(response.status_code,200,response.json);q=response.json
        data=self.data(amount='15.63',scope='business',work_percent=20,business_percent=60,
                       status='review',fx_quote_id=q['id'],fx_confirmed=True)
        saved=self.call(self.owner,f'receipts/{rid}/expense',data)
        self.assertEqual(saved.status_code,200,saved.json);eid=saved.json['id']
        self.assertEqual(self.owner.get('/api/bank-matches/previous').json['matches'],[])
        self.assertTrue(all(t['expense_id'] is None for t in self.ledger()))
        override=self.call(self.owner,'currency/quote',dict(original,method='bank',
            source_note='Final synthetic bank statement',reference_quote_id=q['id']))
        self.assertEqual(override.status_code,200,override.json)
        corrected=dict(data,amount='16',fx_quote_id=override.json['id'],
                       fx_correction_reason='Reviewed actual bank charge',receipt_id=rid)
        self.assertEqual(self.call(self.owner,f'expenses/{eid}',corrected,'PUT').status_code,200)
        plan=self.owner.get('/api/bank-matches/previous').json
        self.assertEqual(plan['matches'],[]);self.assertEqual(plan['ambiguous'],1)
        self.assertTrue(all(t['expense_id'] is None for t in self.ledger()))
        rows=self.owner.get('/api/expenses').json;self.assertEqual(len(rows),1)
        before=rows[0];history=self.owner.get(f'/api/expenses/{eid}/currency-history').json
        self.assertEqual((before['amount_cents'],before['receipt_id'],before['work_percent'],before['business_percent']),(1600,rid,20,60))
        snapshot=json.loads(before['fx_json'])
        self.assertEqual(snapshot['reference_conversion']['aud_cents'],1563)
        self.assertEqual(snapshot['bank_aud_cents'],1600);self.assertEqual(len(history),2)
        self.assertEqual(json.loads(history[-1]['before_json'])['aud_cents'],1563)
        # An explicit selection resolves ambiguity without creating an expense.
        chosen=self.ledger()[0]
        linked=self.call(self.owner,'bank-transactions/'+str(chosen['id']),
                         dict(action='link',version=chosen['version'],expense_id=eid))
        self.assertEqual(linked.status_code,200,linked.json)
        after=self.owner.get('/api/expenses').json;self.assertEqual(len(after),1)
        for key in ('amount_cents','receipt_id','work_percent','business_percent','fx_json'):
            self.assertEqual(after[0][key],before[key])
        self.assertEqual(self.owner.get(f'/api/expenses/{eid}/currency-history').json,history)
        self.assertEqual(sum(t['expense_id']==eid for t in self.ledger()),1)
        self.assertEqual(self.owner.get('/api/receipts/'+rid).status_code,200)

    def test_merchant_identity_is_required(self):
        self.assertTrue(same_merchant('Telstra','VISA TELSTRA PTY LTD AU'))
        self.assertFalse(same_merchant('Cafe','Different restaurant'))
        self.assertFalse(same_merchant('Supplier Alpha','Supplier Beta'))
