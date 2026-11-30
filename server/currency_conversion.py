"""User-reviewed, immutable-at-save currency snapshots and explicit corrections."""
import json
import re
import secrets
import time
from currency_rates import cents, iso, number, reference

def today():
    # Expense/future-date boundaries follow the same workspace calendar as entry.
    import workspace_time
    return workspace_time.today()

def quote(c, d):
    currency = str(d.get('currency', 'AUD')).strip().upper()
    if not re.fullmatch('[A-Z]{3}', currency):
        raise ValueError('Enter a three-letter currency code.')
    amount = number(d.get('original_amount'))
    effective = iso(d.get('effective_date'))
    method = d.get('method', 'reference')
    if method not in ('reference','manual','bank'):
        raise ValueError('Choose reference, manual rate or bank amount.')
    basis = str(d.get('date_basis','')).strip()
    if not basis or len(basis)>500:
        raise ValueError('Record why this conversion date applies (up to 500 characters).')
    bank = d.get('bank_aud')
    bank_cents = None if bank in (None,'') else cents(bank, 1)
    result = dict(currency=currency, original_amount=str(amount), effective_date=effective.isoformat(), date_basis=basis,
                  method=method, orientation='AUD_per_foreign', bank_aud_cents=bank_cents,
                  state='estimate' if effective>today() else 'manual', cache_outage=False)
    if currency=='AUD':
        result.update(rate='1', provider='identity', dataset='AUD', observation_date=effective.isoformat(), attribution='AUD — no conversion')
    elif method=='reference':
        result.update(reference(c,currency,effective,today()))
    else:
        note=str(d.get('source_note','')).strip()
        if not note or len(note)>500:
            raise ValueError('Record the manual rate or bank amount source (up to 500 characters).')
        if method=='bank':
            if bank_cents is None or not amount or number(bank)*amount<=0:
                raise ValueError('Enter an AUD bank amount with the same sign as the original amount.')
            rate=number(bank)/amount
        else:
            rate=number(d.get('manual_rate'))
        if rate<=0:
            raise ValueError('Rate must be positive AUD per one foreign unit.')
        result.update(rate=str(rate),provider='manual',dataset=method,observation_date=None,source_note=note,attribution='User supplied '+method)
    result['aud_cents']=cents(amount,result['rate'])
    if abs(result['aud_cents'])>100_000_000_000:
        raise ValueError('Converted amount is too large.')
    # Even bank overrides retain a separately labelled reference when supplied by the caller's earlier quote.
    reference_id=d.get('reference_quote_id')
    if reference_id and method!='reference':
        from app import g
        row=c.execute('SELECT data FROM fx_quotes WHERE id=? AND user_id=?',(str(reference_id),g.user['id'])).fetchone()
        if not row:
            raise ValueError('Reference quote unavailable; review it again.')
        prior=json.loads(row[0])
        if any(prior[k]!=result[k] for k in ('currency','original_amount','effective_date')) or prior['method']!='reference':
            raise ValueError('Reference quote does not match these original details.')
        result['reference_conversion']=prior
    return result

def prepare(d, existing=None):
    from app import db, fail, g, money
    d.pop('_fx_snapshot',None)
    prior=(existing or {}).get('fx_json','')
    draft=d.get('fx_draft')
    if isinstance(draft,dict) and draft.get('enabled') is True and not d.get('fx_quote_id'):
        preview=draft.get('preview')
        if not isinstance(preview,dict) or not preview.get('id'):
            fail('Review the saved currency draft before filing.')
        d['fx_quote_id']=preview['id'];d['fx_confirmed']=draft.get('confirmed') is True
    qid=d.get('fx_quote_id')
    if not qid:
        if prior and json.loads(prior).get('state')=='provisional' and d.get('status')=='ready':
            fail('Review a new published conversion before marking this provisional expense reviewed.',409)
        if prior and (money(d.get('amount'))!=existing['amount_cents'] or d.get('date')!=existing['date']):
            fail('This expense has a frozen conversion. Review a new conversion and provide a correction reason.',409)
        return
    if not isinstance(qid,str) or len(qid)>100 or d.get('fx_confirmed') is not True:
        fail('Review and confirm the conversion before saving.')
    row=db().execute('SELECT data FROM fx_quotes WHERE id=? AND user_id=?',(qid,g.user['id'])).fetchone()
    if not row:
        fail('Conversion preview unavailable. Review a new conversion.',409)
    snapshot=json.loads(row[0])
    if snapshot['state']=='estimate' or iso(d.get('date'))>today():
        fail('Future conversions are budget estimates only. Do not save a completed future expense.')
    if money(d.get('amount'))!=snapshot['aud_cents']:
        fail('AUD amount changed after preview. Review a new conversion or bank override.',409)
    if snapshot['state']=='provisional' and d.get('status')=='ready':
        fail('Today’s observation is unpublished. Keep this provisional conversion in review.')
    if prior and not str(d.get('fx_correction_reason','')).strip():
        fail('Explain the correction to the saved conversion.')
    if len(str(d.get('fx_correction_reason','')))>500:
        fail('Correction reason must be at most 500 characters.')
    d['_fx_snapshot']=snapshot

def save(eid,d):
    from app import db,g
    snapshot=d.get('_fx_snapshot')
    if snapshot is None:
        return
    before=db().execute('SELECT fx_json FROM expenses WHERE id=?',(eid,)).fetchone()[0]
    after=json.dumps(snapshot,sort_keys=True)
    if before==after:
        return
    db().execute('UPDATE expenses SET fx_json=? WHERE id=?',(after,eid))
    db().execute('INSERT INTO fx_history(expense_id,user_id,before_json,after_json,reason) VALUES (?,?,?,?,?)',
                 (eid,g.user['id'],before,after,str(d.get('fx_correction_reason') or 'Initial reviewed conversion')))

def register(app,auth):
    @app.post('/api/currency/quote')
    @auth('owner','employee')
    def currency_quote():
        from app import db,request,jsonify,g,fail
        # Dedicated lookup quota bounds external calls as well as the general API quota.
        now=int(time.time());key='currency:'+str(g.user['id'])
        db().execute('BEGIN IMMEDIATE')
        row=db().execute('SELECT count,until FROM request_limits WHERE key=?',(key,)).fetchone()
        if row and row[1]>now and row[0]>=20:
            db().rollback();fail('Too many conversion previews. Wait one minute.',429)
        db().execute('INSERT INTO request_limits(key,count,until) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END,until=CASE WHEN until<=? THEN ? ELSE until END',(key,now+60,now,now,now+60))
        db().commit()
        try:
            result=quote(db(),request.get_json())
        except ValueError as exc:
            fail(str(exc))
        qid=secrets.token_urlsafe(24)
        db().execute('DELETE FROM fx_quotes WHERE created_at<?',(int(time.time())-90*86400,))
        db().execute('INSERT INTO fx_quotes VALUES (?,?,?,?)',(qid,g.user['id'],int(time.time()),json.dumps(result)))
        db().commit()
        return jsonify(id=qid,**result)

    @app.get('/api/expenses/<int:eid>/currency-history')
    @auth()
    def currency_history(eid):
        from app import expense,db,jsonify
        expense(eid)
        return jsonify([dict(row) for row in db().execute('SELECT created_at,before_json,after_json,reason FROM fx_history WHERE expense_id=? ORDER BY id',(eid,))])
