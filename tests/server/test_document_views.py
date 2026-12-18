"""Ordinary scoped sharing/notification regressions, synthetic documents and mocked SMTP."""
import html
import io
import re
import unittest
from unittest.mock import patch
from email.message import EmailMessage
from datetime import date, timedelta
from pypdf import PdfReader
import test_billing
from app import app, db
from billing_email_core import add_message_content

class DocumentViewsTest(unittest.TestCase):
    call=test_billing.BillingTest.call
    login=test_billing.BillingTest.login
    create=test_billing.BillingTest.create
    get=test_billing.BillingTest.get
    action=test_billing.BillingTest.action
    email_config=test_billing.BillingTest.email_config
    def setUp(self):
        test_billing.BillingTest.setUp(self);self.email_config();self.client=app.test_client()
        self.call(self.owner,'security/invitations',{'login_url':'https://expenses.example.test'},'PUT')
    def send(self,doc,enabled=True):
        path=f"billing/documents/{doc['id']}";draft=self.owner.get('/api/'+path+'/email-draft').json
        with patch('billing.deliver',return_value=('sent','')) as mail:
            r=self.call(self.owner,path+'/send',dict(recipient=draft['recipient'],subject=draft['subject'],body=draft['body'],version=draft['version'],request_key=draft['request_key'],notify_document_view=enabled,include_acceptance_link=enabled and doc['kind']=='quote'))
        self.assertEqual(r.status_code,200,r.json)
        message=mail.call_args.args[2]
        self.sent_pdf=mail.call_args.args[3]
        match=re.search(r'https://expenses.example.test(/(?:document|quote)/[\w-]{43})',message)
        return match[1] if match else None,message
    def nonce(self,path,client=None,**kw):
        r=(client or self.client).get(path,**kw);self.assertEqual(r.status_code,200)
        m=re.search(r'data-view-nonce="([^"]+)"',r.text)
        return html.unescape(m[1]) if m else None
    def record(self,path,nonce,client=None):
        token=path.rsplit('/',1)[-1]
        return (client or self.client).post('/document/'+token+'/view',json=dict(nonce=nonce,interaction=True),headers={'Origin':'http://localhost','Sec-Fetch-Site':'same-origin'})
    def test_first_view_dedup_owner_private_prefetch_and_revoke(self):
        doc=self.create();path,message=self.send(doc)
        self.assertIsNone(self.nonce(path,self.owner))
        self.assertIsNone(self.nonce(path,headers={'Sec-Purpose':'prefetch'}))
        self.assertEqual(self.client.head(path).status_code,200)
        self.assertEqual(self.client.get(path+'/pdf').mimetype,'application/pdf')
        with app.app_context():
            self.assertIsNone(db().execute('SELECT first_view_at FROM billing_document_views').fetchone()[0])
            self.assertNotIn(path,db().execute('SELECT body FROM billing_outbox').fetchone()[0])
        nonce=self.nonce(path);self.assertTrue(nonce)
        self.assertEqual(self.record(path,nonce).status_code,204)
        with app.app_context(): first=db().execute('SELECT first_view_at FROM billing_document_views').fetchone()[0]
        self.assertEqual(self.record(path,nonce).status_code,204)
        with app.app_context(): self.assertEqual(first,db().execute('SELECT first_view_at FROM billing_document_views').fetchone()[0])
        notices=self.owner.get('/api/workspace-notifications').json['items']
        self.assertEqual(sum(x['kind']=='documentViewed' for x in notices),1)
        from notifications import collect
        with app.test_request_context():
            from flask import g
            g.user={'id':0,'role':'tax_agent'}
            self.assertFalse(any(x['kind']=='documentViewed' for x in collect(g.user)))
        saved=self.get(doc['id'])
        self.assertEqual(self.call(self.owner,f"billing/documents/{doc['id']}/view-link",{'version':saved['version']},'DELETE').status_code,200)
        self.assertEqual(self.client.get(path).status_code,404)
        self.assertEqual(self.client.get(path+'/pdf').status_code,404)
    def test_opt_out_expiry_and_rotation(self):
        doc=self.create();self.assertIsNone(self.send(doc,False)[0]);path,_=self.send(self.get(doc['id']))
        nonce=self.nonce(path)
        new,_=self.send(self.get(doc['id']));self.assertNotEqual(path,new)
        self.assertEqual(self.client.get(path).status_code,404)
        self.assertEqual(self.record(new,nonce).status_code,404)
        with app.app_context(): db().execute('UPDATE billing_document_views SET expires=0');db().commit()
        self.assertEqual(self.client.get(new).status_code,404)
        new,_=self.send(self.get(doc['id']));self.send(self.get(doc['id']),False)
        self.assertEqual(self.client.get(new).status_code,404)
    def test_quote_acceptance_and_download_remain_separate(self):
        doc=self.create(kind='quote');path,_=self.send(doc)
        nonce=self.nonce(path);self.assertTrue(nonce)
        self.assertEqual(self.client.get(path+'/pdf').mimetype,'application/pdf')
        self.assertEqual(self.record(path,nonce).status_code,204)
        self.assertEqual(self.get(doc['id'])['state'],'issued')
        self.assertEqual(self.client.post(path,data={'full_name':'Example Person','authorised':'yes'}).status_code,303)
        self.assertEqual(self.get(doc['id'])['state'],'accepted')
    def test_invoice_badges_on_linked_page_and_pdfs(self):
        invoice_date = date.fromisoformat(self.today)
        due = invoice_date + timedelta(days=14)
        doc = self.create(due_date=due.isoformat())
        path, _ = self.send(doc)
        endpoints = f"/api/billing/documents/{doc['id']}"
        due_text = due.strftime('%d/%m/%Y')

        def check_pdf(data, badge=None):
            rendered = PdfReader(io.BytesIO(data)).pages[0].extract_text()
            self.assertIn(due_text, rendered)
            self.assertNotRegex(rendered, r'\bDUE\b')
            for text in ('OVERDUE', 'PAID IN FULL'):
                if text == badge:
                    self.assertIn(text, rendered)
                else:
                    self.assertNotIn(text, rendered)

        check_pdf(self.sent_pdf)

        def check_presentations(today, badge=None, css=None):
            with patch('billing.local_today', return_value=today.isoformat()):
                page = self.client.get(path)
                self.assertEqual(page.status_code, 200)
                self.assertIn('Due ' + due_text, page.text)
                badges = re.findall(r'<span class="status ([^"]+)">([^<]+)</span>', page.text)
                self.assertEqual(badges, [(css, badge)] if badge else [])
                version = self.get(doc['id'])['version']
                for response in (
                    self.client.get(path + '/pdf'),
                    self.owner.get(endpoints + '/pdf'),
                    self.owner.get(endpoints + f'/email-attachment?version={version}'),
                ):
                    self.assertEqual(response.status_code, 200)
                    check_pdf(response.data, badge)

        check_presentations(invoice_date)
        check_presentations(due)
        payment = test_billing.BillingTest.pay(self, self.get(doc['id']), '10.00')
        self.assertEqual(payment.status_code, 200, payment.json)
        check_presentations(due)
        check_presentations(due + timedelta(days=1), 'OVERDUE', 'due-status')
        payment = test_billing.BillingTest.pay(self, self.get(doc['id']), '100.00')
        self.assertEqual(payment.status_code, 200, payment.json)
        check_presentations(due + timedelta(days=1), 'PAID IN FULL', 'accepted')

    def test_email_link_with_signature(self):
        outgoing=EmailMessage();url='https://expenses.example.test/document/'+'a'*43
        add_message_content(outgoing,'Hello\n\nTotal due: AU $110.00\nView invoice:\n'+url,'<strong>Example business</strong>')
        content=outgoing.get_body(preferencelist=('html',)).get_content()
        self.assertIn('>View invoice</a>',content);self.assertIn('Example business',content)
        self.assertIn('<strong>Total due: AU $110.00</strong>',content)

    def test_normal_authorization_validation_and_link_quota(self):
        doc=self.create();path,_=self.send(doc);nonce=self.nonce(path)
        endpoint=path+'/view'
        self.assertEqual(self.client.post(endpoint,json={'nonce':nonce,'interaction':True}).status_code,403)
        self.assertEqual(self.client.post(endpoint,json={'nonce':nonce,'interaction':False},headers={'Origin':'http://localhost','Sec-Fetch-Site':'same-origin'}).status_code,400)
        self.assertEqual(self.call(self.agent,f"billing/documents/{doc['id']}/view-link",{'version':self.get(doc['id'])['version']},'DELETE').status_code,403)
        self.assertEqual(self.record(path,nonce,self.owner).status_code,204)
        with app.app_context():
            self.assertIsNone(db().execute('SELECT first_view_at FROM billing_document_views').fetchone()[0])
            campaign=db().execute('SELECT campaign FROM billing_document_views').fetchone()[0]
            import time
            db().execute('INSERT INTO request_limits(key,count,until) VALUES (?,60,?)',('document-view:'+campaign,time.time()+60));db().commit()
        self.assertEqual(self.record(path,nonce).status_code,429)
        with app.app_context():
            self.assertIsNone(db().execute('SELECT first_view_at FROM billing_document_views').fetchone()[0])
        from log_privacy import redact
        self.assertNotIn(path.rsplit('/',1)[-1],redact('GET '+path+'/view'))

    def test_configured_https_origin_behind_http_reverse_proxy(self):
        doc=self.create();path,_=self.send(doc);nonce=self.nonce(path)
        response=self.client.post(path+'/view',json={'nonce':nonce,'interaction':True},headers={'Origin':'https://expenses.example.test','Sec-Fetch-Site':'same-origin'})
        self.assertEqual(response.status_code,204)
        self.assertIsNotNone(self.get(doc['id'])['online_view']['first_view_at'])
