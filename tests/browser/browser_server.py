"""Disposable browser-test server. NOT copied into production images.

Only the CI container mounts tests/. SMTP is replaced with an in-memory capture,
so browser tests exercise invitations without sending any messages.
"""
import os
import sys
from pathlib import Path
source = Path(__file__).resolve().parents[2] / 'server'
sys.path.insert(0, str(source if source.is_dir() else Path(__file__).resolve().parents[1]))
from flask import jsonify
from app import app, db
import billing

# Many accelerated workflows share one account in this disposable server.
# Quota enforcement/expiry/isolation are tested with explicit low limits in
# test_email_verification_limits.py; production keeps its 1,200/minute default.
app.config['API_USER_LIMIT'] = 10000

invitations={}
client_emails=[]
def fake_delivery(recipient,subject,message,*args,**kwargs):
    if not recipient.endswith('@example.test'):
        raise ValueError('Browser tests may only use example.test recipients.')
    invitations[recipient]=message
    if kwargs.get('copy'):
        client_emails.append(dict(recipient=recipient,subject=subject,message=message,copy_self=kwargs.get('copy_self')))
    return 'sent',''
billing.deliver=fake_delivery
# Keep captured recovery SMTP deterministic in this disposable test server.
import password_recovery
def recovery_delivery(*args):
    password_recovery.deliver(*args)
    return True
password_recovery.enqueue=recovery_delivery
with app.app_context():
    billing.save_settings('email',{**billing.DEFAULT_MAIL,'host':'smtp.example.test','from_email':'owner@example.test'})
    billing.save_settings('access',{'login_url':'http://127.0.0.1:8788'})
    db().commit()

@app.get('/test/invitations')
def captured_invitations():
    return jsonify(invitations)

@app.get('/test/client-emails')
def captured_client_emails():
    return jsonify(client_emails)

import pocketsmith
from pocketsmith_fixture import BrowserClient
pocketsmith.Client=BrowserClient

# Keep synthetic payroll documents off every real provider during browser tests.
import ai_providers
def unavailable_ai(*args, **kwargs):
    raise ai_providers.AIError('Ollama did not finish reading this synthetic document.')
ai_providers.extract=unavailable_ai

# Public rate fixtures: browser journeys never depend on external providers.
import currency_rates
def currency_fixture(url):
    if url == currency_rates.RBA_URL:
        return "Title,USD,SGD\nFrequency,Daily,Daily\nSeries ID,FXRUSD,FXRSGD\n08-Oct-2026,0.625,0.8\n09-Oct-2026,0.64,0.81\n"
    raise OSError("Synthetic provider unavailable")
currency_rates.fetch=currency_fixture

app.run(host='0.0.0.0',port=int(os.environ.get('PORT','8788')),threaded=True)
