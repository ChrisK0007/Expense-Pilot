"""Billing documents endpoints and services."""
from billing import bp, owner, reader
from billable_expenses import save_links, validate_links
from billing_workspace import bounded_preview

@bp.route('/documents', methods=['GET', 'POST'])
@reader
def documents():
    from billing import body, can_write, db, fail, g, hydrate, insert_document, jsonify, request, rows, validate_document
    if request.method == 'POST':
        if not can_write():
            fail('Read-only access.', 403)
        payload = body()
        if {'reminders_enabled', 'reminder_options'} & payload.keys() and g.user['role'] != 'owner':
            fail('Only the owner can change automatic reminder preferences.', 403)
        import hashlib, json, re
        key = payload.get('request_key')
        if key is not None and (not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9-]{16,80}', key)):
            fail('Invalid invoice request key.')
        fingerprint = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(',',':')).encode()).hexdigest()
        db().execute('BEGIN IMMEDIATE')
        if key:
            prior = db().execute('SELECT fingerprint,document_id FROM billing_document_requests WHERE user_id=? AND request_key=?', (g.user['id'],key)).fetchone()
            if prior:
                if prior['fingerprint'] != fingerprint: fail('This request key was already used for different invoice details.',409)
                if not db().execute('SELECT id FROM billing_documents WHERE id=?', (prior['document_id'],)).fetchone(): fail('That invoice was deleted. Start a new invoice.',409)
                db().commit()
                return jsonify(id=prior['document_id'])
        values = validate_document(payload,billable=True)
        from billing_workspace import consume_draft
        consume_draft(payload, 'new-' + values['kind'])
        linked=validate_links(values)
        did = insert_document(values, custom_number=payload.get('number'))
        save_links(did,linked)
        if key:
            db().execute('INSERT INTO billing_document_requests(user_id,request_key,fingerprint,document_id) VALUES (?,?,?,?)', (g.user['id'],key,fingerprint,did))
        db().commit()
        return jsonify(id=did)
    where = '1=1'
    results = [hydrate(r) for r in rows(f'SELECT * FROM billing_documents WHERE {where} ORDER BY issue_date DESC,id DESC')]
    for doc in results:
        doc['business'].pop('logo', None)
        doc['description'] = ' · '.join(line['description'] for line in doc['lines'])
        doc.pop('lines', None)
    return jsonify(results)


@bp.route('/documents/<int:did>', methods=['GET', 'PUT', 'DELETE'])
@reader
def document_detail(did):
    from billing import audit, body, can_write, db, document, fail, g, json, jsonify, one, request, revision, rows, validate_document
    if request.method == 'GET':
        doc = document(did)
        if doc['kind'] == 'invoice' and doc['state'] == 'draft':
            from billing import document_defaults, payment_details_differ
            doc['payment_details_differ_from_default'] = payment_details_differ(
                doc['payment_details'], document_defaults()['invoice_payment_details'])
        from quote_acceptance import details
        doc['online_acceptance'] = details(doc)
        from document_views import details as view_details
        doc['online_view'] = view_details(doc)
        doc['payments'] = rows('SELECT * FROM billing_payments WHERE document_id=? ORDER BY id', (did,))
        doc['emails'] = rows('SELECT id,recipient,subject,state,error,created_at,message_kind FROM billing_outbox WHERE document_id=? ORDER BY id DESC', (did,)) if g.user['role'] == 'owner' else []
        return jsonify(doc)
    if not can_write():
        fail('Read-only access.', 403)
    payload = body()
    db().execute('BEGIN IMMEDIATE')
    doc = document(did)
    revision(doc, payload)
    if request.method == 'DELETE':
        if doc['kind'] == 'quote' and doc['state'] not in ('draft', 'accepted'):
            fail('Only draft and accepted quotes can be deleted. Void an issued quote to retain its history.', 409)
        if one("SELECT id FROM billing_outbox WHERE document_id=? AND state IN ('sending','unknown')", (did,)):
            fail('Resolve the pending or uncertain email delivery before deleting this document.', 409)
        if doc['source_quote']:
            from quote_acceptance import revoke
            revoke(doc['source_quote'])
            db().execute("UPDATE billing_documents SET state='accepted',version=version+1 WHERE id=?", (doc['source_quote'],))
        db().execute('UPDATE billing_time SET document_id=NULL WHERE document_id=?', (did,))
        db().execute('DELETE FROM billing_payments WHERE document_id=?', (did,))
        db().execute('DELETE FROM billing_outbox WHERE document_id=?', (did,))
        db().execute('DELETE FROM billing_documents WHERE id=?', (did,))
        audit(doc['kind'] + ' deleted', f"{did} ({doc['number']})")
    else:
        from billing_revisions import editable, remember, check_payments
        editable(doc)
        if doc['state']!='draft' and (doc['kind']!='invoice' or doc['state']!='issued'):
            fail('Only draft quotes can be fully edited.',409)
        payload.setdefault('due_date_manual',bool(doc['due_date_manual']))
        payload.setdefault('payment_details', doc['payment_details'])
        if {'reminders_enabled', 'reminder_options'} & payload.keys() and g.user['role'] != 'owner':
            fail('Only the owner can change automatic reminder preferences.', 403)
        payload.setdefault('reminders_enabled', bool(doc['reminders_enabled']))
        payload.setdefault('reminder_options', doc['reminder_options'])
        schedule=one('SELECT terms FROM billing_schedules WHERE id=?',(doc['schedule_id'],)) if doc['schedule_id'] and str(payload.get('client_id'))==str(doc['client_id']) else None
        values = validate_document(payload, terms=schedule['terms'] if schedule else None,
                                   billable=True, previous_client=doc['client'])
        if values['kind'] != doc['kind']:
            fail('Document type cannot be changed.')
        if one('SELECT id FROM billing_time WHERE document_id=?', (did,)) and values['client_id'] != doc['client_id']:
            fail('This invoice contains linked time entries for its current client.')
        linked=validate_links(values,did)
        if doc['state']=='issued' and not {line['source_expense_id'] for line in doc['lines'] if line.get('source_expense_id')} <= set(linked):
            fail('Void an issued invoice before removing a billed expense.',409)
        check_payments(doc,values)
        from billing_workspace import consume_draft
        consume_draft(payload, 'document-' + str(did))
        remember(doc)
        if 'number' in payload:
            from billing_numbers import change_number
            change_number(doc, payload['number'], bump_version=False)
        columns = ['client_id', 'client', 'business', 'tax_mode', 'issue_date', 'due_date', 'notes', 'reference',
                   'payment_details', 'lines', 'subtotal_cents', 'gst_cents', 'total_cents', 'reminders_enabled', 'reminder_options', 'due_date_manual']
        data = [json.dumps(values[k]) if k in ('client', 'business', 'lines', 'reminder_options') else values[k] for k in columns]
        db().execute('UPDATE billing_documents SET ' + ','.join(k + '=?' for k in columns) + ',version=version+1 WHERE id=?', data + [did])
        save_links(did,linked)
        if doc['state']=='issued':
            db().execute('UPDATE billing_documents SET needs_reissue=1 WHERE id=?',(did,))
        audit('invoice amended' if doc['state']=='issued' else 'draft updated', did)
    db().commit()
    return jsonify(ok=True)


@bp.put('/documents/<int:did>/number')
@reader
def document_number(did):
    from billing import body, db, document, jsonify, revision
    from billing_numbers import change_number
    payload = body()
    db().execute('BEGIN IMMEDIATE')
    doc = document(did)
    revision(doc, payload)
    from billing_revisions import editable, remember
    editable(doc)
    remember(doc)
    changed = change_number(doc, payload.get('number'))
    if doc['state']=='issued' and changed:
        db().execute('UPDATE billing_documents SET needs_reissue=1 WHERE id=?',(did,))
    db().commit()
    return jsonify(ok=True)


@bp.put('/documents/<int:did>/wording')
@reader
def document_wording(did):
    from billing import audit, body, db, document, fail, g, json, jsonify, now, revision, txt
    payload = body()
    if set(payload) - {'version', 'descriptions', 'reference', 'notes', 'payment_details'}:
        fail('Only document wording can be changed here.')
    db().execute('BEGIN IMMEDIATE')
    doc = document(did)
    revision(doc, payload)
    from billing_revisions import editable, remember
    editable(doc)
    remember(doc)
    descriptions = payload.get('descriptions')
    if not isinstance(descriptions, list) or len(descriptions) != len(doc['lines']):
        fail('Provide a description for each existing line.')
    if any(not isinstance(v, str) or not v.strip() for v in descriptions):
        fail('Every line needs a description.')
    descriptions = [txt(v, 1000) for v in descriptions]
    values = {key: txt(payload.get(key, doc[key]), limit) for key, limit in [('reference', 100), ('notes', 5000), ('payment_details', 2000)]}
    # Preserve the previous wording and full line values before changing the displayed PDF.
    previous = {key: doc[key] for key in ('lines', 'reference', 'notes', 'payment_details')}
    db().execute('INSERT INTO billing_wording_history(document_id,version,user_id,previous,changed_at) VALUES (?,?,?,?,?)',
                 (did, doc['version'], g.user['id'], json.dumps(previous), now()))
    for line, description in zip(doc['lines'], descriptions):
        line['description'] = description
    db().execute('UPDATE billing_documents SET lines=?,reference=?,notes=?,payment_details=?,version=version+1 WHERE id=?',
                 (json.dumps(doc['lines']), values['reference'], values['notes'], values['payment_details'], did))
    if doc['kind']=='invoice' and doc['state']=='issued':
        db().execute('UPDATE billing_documents SET needs_reissue=1 WHERE id=?',(did,))
    if doc['kind'] == 'quote':
        from quote_acceptance import revoke
        revoke(did)
    audit('document wording updated', did)
    db().commit()
    return jsonify(ok=True)


@bp.post('/documents/<int:did>/action')
@reader
def document_action(did):
    from billing import audit, body, date, db, document, fail, insert_document, jsonify, local_today, one, ready_to_issue, revision, timedelta, validate_document
    payload = body()
    action = payload.get('action')
    db().execute('BEGIN IMMEDIATE')
    doc = document(did)
    revision(doc, payload)
    result_id = did
    if action == 'issue':
        if doc['state'] != 'draft' and not (doc['state']=='issued' and doc['needs_reissue']):
            fail('Only drafts or amended invoices can be issued.', 409)
        ready_to_issue(doc)
        from billing_numbers import record_issued
        record_issued(doc)
        db().execute("UPDATE billing_documents SET state='issued',needs_reissue=0,version=version+1 WHERE id=?", (did,))
    elif action in ('accepted', 'declined'):
        if doc['kind'] != 'quote' or doc['state'] != 'issued':
            fail('Only issued quotes can be marked accepted or declined.', 409)
        if action == 'declined' or doc['due_date'] < local_today():
            from quote_acceptance import revoke
            revoke(did)
        db().execute('UPDATE billing_documents SET state=?,version=version+1 WHERE id=?', (action, did))
    elif action == 'convert':
        if doc['kind'] != 'quote' or doc['state'] != 'accepted':
            fail('Mark the quote accepted before converting it.', 409)
        payload = {**doc, 'kind': 'invoice', 'reminders_enabled': True, 'due_date_manual':False, 'issue_date': local_today(),
                   'due_date': (date.fromisoformat(local_today()) + timedelta(days=doc['client']['terms'])).isoformat()}
        if not doc['payment_details']:
            payload.pop('payment_details')
        values = validate_document(payload)
        result_id = insert_document(values, source_quote=did)
        from quote_acceptance import revoke
        revoke(did)
        db().execute("UPDATE billing_documents SET state='converted',version=version+1 WHERE id=?", (did,))
    elif action == 'duplicate':
        payload = {**doc, 'reminders_enabled': bool(doc['reminders_enabled']), 'due_date_manual':False, 'issue_date': local_today(), 'due_date': (date.fromisoformat(local_today()) + timedelta(days=doc['client']['terms'])).isoformat()}
        result_id = insert_document(validate_document(payload))
    elif action == 'void':
        if doc['paid_cents'] or doc['state'] in ('void', 'converted', 'draft'):
            fail('Only issued, unpaid documents can be voided. Reverse recorded payments first.', 409)
        if one("SELECT id FROM billing_outbox WHERE document_id=? AND state IN ('sending','unknown')", (did,)):
            fail('Resolve the pending or uncertain email delivery before voiding this document.', 409)
        if doc['kind'] == 'quote':
            from quote_acceptance import revoke
            revoke(did)
        db().execute("UPDATE billing_documents SET state='void',version=version+1 WHERE id=?", (did,))
        save_links(did,[])
        db().execute('UPDATE billing_time SET document_id=NULL WHERE document_id=?', (did,))
    else:
        fail('Unknown document action.')
    audit('document ' + str(action), did)
    db().commit()
    return jsonify(id=result_id)


@bp.put('/documents/<int:did>/sharing')
@owner
def sharing(did):
    from billing import audit, body, db, document, jsonify, revision
    payload = body()
    db().execute('BEGIN IMMEDIATE')
    doc = document(did)
    revision(doc, payload)
    db().execute('UPDATE billing_documents SET shared=?,version=version+1 WHERE id=?', (int(payload.get('shared') is True), did))
    audit('document sharing updated', did)
    db().commit()
    return jsonify(ok=True)


@bp.get('/documents/<int:did>/pdf-preview')
@reader
@bounded_preview
def saved_pdf_preview(did):
    from billing import document, pdf_document, request, revision
    from billing_workspace import pdf_preview_image
    doc = document(did)
    revision(doc, {'version': request.args.get('version', type=int)})
    return pdf_preview_image(pdf_document(doc), include_pdf=False)


@bp.get('/documents/<int:did>/pdf')
@reader
def download_pdf(did):
    from billing import document, io, pdf_document, send_file
    doc = document(did)
    return send_file(io.BytesIO(pdf_document(doc)), mimetype='application/pdf', as_attachment=True, download_name=doc['number'] + '.pdf')


def payment_details(doc, data):
    from billing import cents, day, decimal_value, fail, local_today, txt
    if doc['needs_reissue']:
        fail('Reissue the amended invoice before recording another payment.', 409)
    amount = cents(decimal_value(data.get('amount'), 'payment amount', '0.01') * 100)
    when = day(data.get('date'))
    if when > local_today() or when < doc['issue_date']:
        fail('Payment date must be between the issue date and today.')
    if doc['kind'] != 'invoice' or doc['state'] != 'issued' or amount > doc['balance_cents']:
        fail('Record payments only on issued invoices and up to the remaining balance.', 409)
    return when, amount, txt(data.get('reference'), 200)


@bp.post('/documents/<int:did>/payments/preview')
@reader
@bounded_preview
def preview_payment(did):
    from billing import body, db, document, revision
    from billing_emails import document_attachment
    from billing_workspace import pdf_preview_image
    data = body()
    db().execute('BEGIN')
    doc = document(did)
    revision(doc, data)
    when, amount, reference = payment_details(doc, data)
    pdf, _ = document_attachment(doc, 'receipt', dict(date=when, amount_cents=amount, reference=reference))
    return pdf_preview_image(pdf)


@bp.post('/documents/<int:did>/payments')
@reader
def add_payment(did):
    from billing import audit, body, db, document, fail, jsonify, now, one, request_key, revision
    payload = body()
    key = request_key(payload.get('request_key'))
    db().execute('BEGIN IMMEDIATE')
    existing = one('SELECT id,document_id FROM billing_payments WHERE request_key=?', (key,))
    if existing:
        if existing['document_id'] != did:
            fail('Request key already used.', 409)
        return jsonify(id=existing['id'])
    doc = document(did)
    revision(doc, payload)
    when, amount, reference = payment_details(doc, payload)
    cur = db().execute('INSERT INTO billing_payments(document_id,date,amount_cents,reference,request_key,created_at) VALUES (?,?,?,?,?,?)',
                       (did, when, amount, reference, key, now()))
    db().execute('UPDATE billing_documents SET version=version+1 WHERE id=?', (did,))
    audit('invoice payment recorded', did)
    db().commit()
    return jsonify(id=cur.lastrowid)


@bp.get('/documents/<int:did>/email-attachment')
@owner
@bounded_preview
def preview_email_attachment(did):
    from billing import db, document, fail, request, send_file
    from billing_emails import document_attachment, validate_message_kind
    from billing_workspace import pdf_preview_image
    import io
    db().execute('BEGIN')
    doc = document(did)
    if request.args.get('version', type=int) != doc['version']:
        fail('The document changed. Reopen the email to preview the current attachment.', 409)
    kind = request.args.get('kind', 'document')
    validate_message_kind(doc, kind)
    if doc['state'] == 'draft':
        doc['state'] = 'issued'
    pdf, filename = document_attachment(doc, kind)
    if request.args.get('format') == 'image':
        return pdf_preview_image(pdf, include_pdf=False)
    return send_file(io.BytesIO(pdf), mimetype='application/pdf', as_attachment=True, download_name=filename)


@bp.get('/documents/<int:did>/email-draft')
@owner
def email_draft(did):
    from billing import document, email_copy_defaults, jsonify, mail_settings, request, secrets
    from billing_emails import document_message
    doc, config = document(did), mail_settings()
    kind = request.args.get('kind') or ('reminder_manual' if request.args.get('reminder') == '1' else 'document')
    draft = document_message(doc, kind)
    from billing_workspace import attachment_list
    from quote_acceptance import pending, public_origin
    draft['attachments'] = attachment_list(did)
    draft['view_available'] = kind != 'receipt' and doc['state'] in ('draft','issued') and bool(public_origin())
    draft['acceptance_available'] = kind == 'document' and pending(doc) and bool(public_origin())
    return jsonify(**draft, **email_copy_defaults(config), recipient=doc['client']['email'], from_email=config['from_email'],
                   from_name=config['from_name'], reply_to=config['reply_to'],
                   attachment_url=f'/api/billing/documents/{did}/' + ('receipt' if kind == 'receipt' else 'pdf'),
                   filename=doc['number'] + ('-receipt' if kind == 'receipt' else '') + '.pdf',
                   ready=bool(config['host'] and config['from_email']), request_key=secrets.token_hex(24), version=doc['version'])


@bp.post('/documents/<int:did>/send')
@owner
def send_document(did):
    from billing import body, db, document, email, email_copy_choice, fail, header, jsonify, mail_settings, one, request_key, revision, txt
    from billing_emails import clean_signature, deliver_queued, email_templates, queue_document_email
    payload = body()
    copy_self = email_copy_choice(payload)
    key = request_key(payload.get('request_key'))
    recipient, subject, message = email(payload.get('recipient'), True), header(payload.get('subject')), txt(payload.get('body'), 20000)
    if not subject or not message:
        fail('Email subject and message are required.')
    if not mail_settings()['host'] or not mail_settings()['from_email']:
        fail('Configure your email account before sending.')
    db().execute('BEGIN IMMEDIATE')
    previous = one('SELECT * FROM billing_outbox WHERE request_key=?', (key,))
    if previous:
        if previous['document_id'] != did:
            fail('Request key already used.', 409)
        return jsonify(state=previous['state'], error=previous['error'])
    doc = document(did)
    revision(doc, payload)
    kind = payload.get('message_kind', 'document')
    # Automatic reminder types are generated only by the configured scheduler.
    if kind not in ('document', 'reminder_manual', 'receipt'):
        fail('Choose an invoice, reminder or payment receipt email.')
    signature = clean_signature(email_templates()['signature_html'])[0] if payload.get('include_signature', True) else ''
    from billing_workspace import selected_attachments
    import json
    attachments = selected_attachments(did, payload.get('attachment_ids', []))
    notify = payload.get('notify_document_view', False)
    if type(notify) is not bool: fail('Choose on/off for online views.')
    view_url = None
    if notify and doc['kind']=='quote' and payload.get('include_acceptance_link') is not True:
        fail('Include the online quote acceptance link to enable quote view alerts.')
    if payload.get('include_acceptance_link') is True or (notify and doc['kind']=='quote'):
        if kind != 'document':
            fail('Only quote emails can include an online acceptance link.')
        from quote_acceptance import email_link
        quote_url = email_link(doc, recipient)
        if notify:
            from document_views import prepare
            view_url = prepare(doc, quote_url)
        else:
            message += '\n\nReview and accept this quote online:\n' + quote_url
    elif notify:
        if kind == 'receipt': fail('Payment receipts do not support online view alerts.')
        from document_views import prepare
        view_url = prepare(doc)
    if not notify and kind != 'receipt':
        from document_views import revoke
        revoke(did)
    if view_url:
        message += '\n\n' + ('Total due: AU $' + format(doc['balance_cents']/100, ',.2f') + '\n' if doc['kind']=='invoice' else '')
        message += 'View ' + doc['kind'] + ':\n' + view_url
    oid, attachment, filename = queue_document_email(doc, recipient, subject, message, key, kind, signature)
    if view_url:
        # History stores no bearer capability. SMTP receives the in-memory message.
        db().execute('UPDATE billing_outbox SET body=? WHERE id=?', (message.replace(view_url, '[Secure document link]'), oid))
    db().execute('UPDATE billing_outbox SET attachments_json=? WHERE id=?', (json.dumps([{k: a[k] for k in ('id','filename','mime','sha256')} for a in attachments]), oid))
    db().commit()
    state, error = deliver_queued(oid, recipient, subject, message, attachment, filename, signature, copy_self=copy_self, attachments=attachments)
    return jsonify(state=state, error=error)
