"""Versioned drive backups. Confirmations share the reviewed-journey transaction."""
import json
import uuid

from flask import g, jsonify, request

import journey_routes
import tracking as t
import vehicle_logbook

CONFLICT = 'This draft changed on another device. Refresh Drives before continuing.'


def ref(value):
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        t.fail('Invalid drive reference.')


def owner():
    if g.user['role'] != 'owner':
        t.fail('Drive backups are private to their owner.', 403)
    return g.user['id']


def row(key):
    result = t.one('SELECT * FROM journey_drafts WHERE client_ref=?', (key,))
    if result and result['user_id'] != owner():
        t.fail('Drive backup not found.', 404)
    return result


def version_matches(existing, data):
    accepted = (data.get("draft_version"), data.get("pending_version"))
    return existing['version'] in accepted


def checked_backup(data, key):
    allowed = {'client_ref','vehicle_id','date','date_timezone','origin','destination','purpose',
               'scope','percent','distance','started_at','ended_at','route','version','draft_version',
               'pending_version','manual','check_route','automatic'}
    if set(data) - allowed or ref(data.get('client_ref')) != key:
        t.fail('Invalid drive backup fields.')
    vid = data.get('vehicle_id')
    if type(vid) is not int or not 0 < vid < 2**63:
        t.fail('Choose a vehicle.')
    t.vehicle(vid, owner())
    fields = {}
    for name, limit in [('origin', 200), ('destination', 200), ('purpose', 1000)]:
        text = data.get(name, '')
        if not isinstance(text, str) or len(text) > limit:
            t.fail('Invalid drive details.')
        fields[name] = text
    for name in ('manual', 'check_route', 'automatic'):
        value = data.get(name, False)
        if type(value) is not bool:
            t.fail('Invalid drive flags.')
        fields[name] = value
    scope, percent = data.get('scope'), data.get('percent')
    if scope not in ('personal','work','business') or type(percent) is not int or not 0 <= percent <= 100:
        t.fail('Check the drive classification.')
    # A stopped GPS recording may still need distance, addresses or a purpose.
    distance = t.meters(data.get('distance'))
    if distance > 100000000:
        t.fail('Check the drive distance.')
    day = t.day(data.get('date'))
    start, stop, _ = vehicle_logbook.metadata(dict(data, date=day))
    fields.update(date=day, date_timezone=vehicle_logbook.date_timezone(data), scope=scope,
                  percent=percent if scope != 'personal' else 0, distance_m=distance,
                  started_at=start, ended_at=stop)
    route = journey_routes.archive(data.get('route'))
    if not route:
        t.fail('Include the route archive, even for a manual drive.')
    return vid, json.dumps(fields, sort_keys=True, separators=(',', ':')), route


def summary(item):
    details = json.loads(item['details']) if item['details'] else {}
    return dict(details, client_ref=item['client_ref'], vehicle_id=item['vehicle_id'],
                state=item['state'], version=item['version'])


def close(key, state):
    # Retain no GPS or financial details in a tombstone. A delayed offline
    # write must never resurrect a discarded or confirmed drive.
    t.db().execute("""UPDATE journey_drafts SET vehicle_id=NULL, details=NULL,
        route_json=NULL, state=? WHERE client_ref=? AND user_id=?""", (state, key, owner()))


def review_data(data):
    """Called inside the transaction that creates the final record."""
    if not data.get('client_ref'):
        if data.get('from_backup'):
            t.fail('No drive selected.')
        return data, None
    key = ref(data['client_ref'])
    backup = row(key)
    if not backup or backup['state'] == 'reviewed':
        if data.get('from_backup'):
            t.fail('This draft has already been processed. Refresh Drives.', 409)
        return data, None  # Includes exact retries via journey_upload_receipts.
    if backup['state'] != 'draft' or not version_matches(backup, data):
        t.fail(CONFLICT, 409)
    if not str(data.get('vehicle_id')).isdigit() or len(str(data.get('vehicle_id'))) > 18:
        t.fail('Choose a vehicle.')
    t.vehicle(data.get('vehicle_id'), owner())
    if data.get('from_backup') is True:
        original = json.loads(backup['details'])
        if original['check_route'] and data.get('route_checked') is not True:
            t.fail('Check the route and distance before confirming.')
        # Browser confirmation never round-trips the GPS through form fields.
        data = dict(data, route=json.loads(backup['route_json']), date=original['date'],
                    date_timezone=original['date_timezone'], started_at=original['started_at'],
                    ended_at=original['ended_at'])
    if not isinstance(data.get('route'), dict):
        t.fail('Include the confirmed route.')
    return data, key


def register():
    @t.bp.get('/journey-drafts')
    @t.access
    def drafts_index():
        active_only = '' if request.args.get('closed') == '1' else " AND state='draft'"
        items = t.rows("""SELECT client_ref, vehicle_id, version, state, details FROM journey_drafts
                          WHERE user_id=?""" + active_only, (owner(),))
        return jsonify(sorted(map(summary, items), key=lambda d: (d.get('date', ''), d.get('started_at') or 0), reverse=True))

    @t.bp.route('/journey-drafts/<uuid:identifier>', methods=['GET','PUT','DELETE'])
    @t.access
    def draft_item(identifier):
        uid, key = owner(), str(identifier)
        if request.method in ('GET', 'HEAD'):
            current = row(key)
            if not current or current['state'] != 'draft':
                t.fail('Drive backup not found.', 404)
            return jsonify(dict(summary(current), route=json.loads(current['route_json'])))
        data = t.body()
        t.db().execute('BEGIN IMMEDIATE')
        current = row(key)
        if request.method == 'DELETE':
            if not current or current['state'] == 'reviewed':
                t.fail('Drive backup not found.', 404)
            if not version_matches(current, data):
                t.fail(CONFLICT, 409)
            if current['state'] == 'draft':
                close(key, 'discarded')
                t.audit('drive draft discarded', key)
            t.db().commit()
            return jsonify(client_ref=key, state='discarded')
        if ((current and current['state'] != 'draft')
                or t.one('SELECT 1 FROM journey_upload_receipts WHERE client_ref=?', (key,))
                or t.one('SELECT 1 FROM vehicle_journeys WHERE client_ref=?', (key,))):
            t.fail('This drive has already been processed. Refresh Drives.', 409)
        version = ref(data.get('version'))
        vid, details, route = checked_backup(data, key)
        if current and current['version'] == version:
            if (current['vehicle_id'], current['details'], current['route_json']) != (vid, details, route):
                t.fail(CONFLICT, 409)
        else:
            if current and not version_matches(current, data):
                t.fail(CONFLICT, 409)
            t.db().execute("""INSERT INTO journey_drafts
                 (client_ref,user_id,vehicle_id,version,state,details,route_json) VALUES (?,?,?,?,'draft',?,?)
                 ON CONFLICT(client_ref) DO UPDATE SET version=excluded.version, vehicle_id=excluded.vehicle_id,
                 details=excluded.details, route_json=excluded.route_json""", (key, uid, vid, version, details, route))
            t.audit('drive draft backed up', key)
        t.db().commit()
        return jsonify(client_ref=key, version=version, state='draft', route_saved=True)
