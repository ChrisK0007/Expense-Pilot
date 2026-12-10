"""Opt-in first-party document views. No visitor identity or network data is retained."""
import hashlib
import io
import re
import secrets
import time
from urllib.parse import urlsplit
from flask import Blueprint, current_app, g, jsonify, render_template, request, send_file
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from billing import bp, owner

public = Blueprint('document_views', __name__, url_prefix='/document')


def digest(token):
    return hashlib.sha256(token.encode('ascii')).hexdigest()


def revoke(did):
    from billing import db
    db().execute('UPDATE billing_document_views SET revoked=1 WHERE document_id=?', (did,))


def prepare(doc, quote_url=None):
    from billing import db, fail
    from quote_acceptance import public_origin
    origin = public_origin()
    if not origin or doc['state'] not in ('draft', 'issued'):
        fail('Online views need an HTTPS workspace address and a current document.', 409)
    token = urlsplit(quote_url).path.rsplit('/', 1)[-1] if quote_url else secrets.token_urlsafe(32)
    db().execute('''INSERT INTO billing_document_views(document_id,token_hash,campaign,expires)
        VALUES (?,?,?,?) ON CONFLICT(document_id) DO UPDATE SET token_hash=excluded.token_hash,
        campaign=excluded.campaign,expires=excluded.expires,first_view_at=NULL,revoked=0''',
        (doc['id'], digest(token), secrets.token_hex(16), time.time()+30*86400))
    return quote_url or origin + '/document/' + token


def find(token):
    from billing import one, document
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}', token): return None, None
    row = one('SELECT * FROM billing_document_views WHERE token_hash=? AND revoked=0', (digest(token),))
    if not row: return None, None
    doc = document(row['document_id'])
    if doc['kind'] == 'quote':
        from quote_acceptance import find as quote_find
        quote, _ = quote_find(token)
        if not quote: return None, None
    elif row['expires'] <= time.time() or doc['state'] != 'issued' or doc['needs_reissue']:
        return None, None
    return doc, row


def serializer():
    return URLSafeTimedSerializer(current_app.secret_key, salt='document-first-view-v1')


def tracking(token):
    # Workspace users always use an untracked preview, including copied public links.
    if getattr(g, 'user', None) or request.method != 'GET': return None
    if any('prefetch' in request.headers.get(h, '').lower() or 'prerender' in request.headers.get(h, '').lower()
           for h in ('Purpose', 'Sec-Purpose')): return None
    doc, row = find(token)
    if not doc or row['first_view_at']: return None
    return dict(endpoint='/document/'+token+'/view', nonce=serializer().dumps({'campaign':row['campaign']}))


@public.after_request
def privacy_headers(response):
    response.headers['X-Robots-Tag']='noindex, nofollow, noarchive'
    return response


@public.get('/privacy')
def privacy():
    return render_template('document_privacy.html')


@public.get('/<token>')
def view(token):
    from billing import aud, date_au
    doc, row = find(token)
    if not doc or doc['kind'] != 'invoice': return render_template('document_view.html', doc=None), 404
    return render_template('document_view.html', doc=doc, aud=aud, date_au=date_au, tracking=tracking(token))


@public.get('/<token>/pdf')
def pdf(token):
    from billing import pdf_document
    doc, row = find(token)
    if not doc or doc['kind'] != 'invoice': return jsonify(error='Document unavailable.'), 404
    return send_file(io.BytesIO(pdf_document(doc)), mimetype='application/pdf', as_attachment=True, download_name=doc['number']+'.pdf')


@public.post('/<token>/view')
def record_view(token):
    from billing import db, now
    if getattr(g, 'user', None): return '', 204
    # First-party JS supplies an explicit same-origin nonce; cross-origin posts never qualify.
    from quote_acceptance import public_origin
    origins = {request.host_url.rstrip('/')}
    if public_origin(): origins.add(public_origin())
    if request.headers.get('Origin') not in origins or request.headers.get('Sec-Fetch-Site') != 'same-origin':
        return '', 403
    if request.headers.get('Purpose') or request.headers.get('Sec-Purpose'): return '', 204
    data=request.get_json(silent=True)
    if not isinstance(data, dict) or data.get('interaction') is not True: return '', 400
    nonce=data.get('nonce')
    if not isinstance(nonce, str) or len(nonce)>1024: return '', 400
    try: proof=serializer().loads(nonce,max_age=900)
    except (BadSignature, SignatureExpired): return '', 403
    db().execute('BEGIN IMMEDIATE')
    doc,row=find(token)
    if not doc or proof != {'campaign':row['campaign']}:
        db().rollback(); return '', 404
    # A per-link quota is shared by workers and stores no visitor address.
    key = 'document-view:' + row['campaign']
    clock = time.time()
    db().execute('DELETE FROM request_limits WHERE key=? AND until<=?', (key, clock))
    count = db().execute('SELECT count FROM request_limits WHERE key=?', (key,)).fetchone()
    if count and count['count'] >= 60:
        db().rollback(); return '', 429, {'Retry-After':'60'}
    db().execute('INSERT INTO request_limits(key,count,until) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1', (key,clock+60))
    db().execute('UPDATE billing_document_views SET first_view_at=? WHERE document_id=? AND campaign=? AND first_view_at IS NULL AND revoked=0',
                 (now(),doc['id'],row['campaign']))
    db().commit()
    return '', 204


def details(doc):
    from billing import one
    if not getattr(g,'user',None) or g.user['role']!='owner': return None
    row=one('SELECT expires,first_view_at,revoked FROM billing_document_views WHERE document_id=?',(doc['id'],))
    return row


@bp.delete('/documents/<int:did>/view-link')
@owner
def revoke_document_view_link(did):
    from billing import body, db, document, revision, audit
    db().execute('BEGIN IMMEDIATE');doc=document(did);revision(doc,body());revoke(did)
    # A quote has one scoped link: revocation must also close acceptance/download access.
    if doc['kind']=='quote':
        from quote_acceptance import revoke as revoke_quote
        revoke_quote(did)
    audit('document view link revoked',did);db().commit()
    return jsonify(ok=True)
