"""Synthetic delegated Share Sheet receipt capability cases."""
import io
import unittest
import uuid
from unittest.mock import patch

from PIL import Image
from app import app, db
from test_app import AppTest


class ShareInboxTest(unittest.TestCase):
    setUp = AppTest.setUp
    call = AppTest.call
    login = AppTest.login

    def grant(self):
        phone = app.test_client()
        self.assertEqual(self.call(phone, 'login', dict(email='owner@example.test',
            password='Owner-password-123', device_name='Synthetic iPhone')).status_code, 200)
        self.assertTrue(phone.get('/api/session').json['capabilities']['share_inbox_upload'])
        self.assertEqual(phone.post('/api/receipts/share/grant', json={}).status_code, 403)
        response = self.call(phone, 'receipts/share/grant', {})
        self.assertEqual(response.status_code, 200, response.json)
        self.assertTrue(response.json['instance_id'])
        return phone, response.json

    def send(self, client, token, reference, colour='white', extra=None, **headers):
        image = io.BytesIO()
        Image.new('RGB', (32, 32), colour).save(image, 'PNG')
        image.seek(0)
        fields = dict(file=(image, 'synthetic.png'), client_ref=reference)
        fields.update(extra or {})
        return client.post('/api/receipts/share', data=fields,
                           headers={'Authorization': 'Bearer ' + token, **headers})

    def test_scope_retry_conflict_and_session_revocation(self):
        self.assertEqual(self.call(self.owner, 'receipts/share/grant', {}).status_code, 403)
        phone, grant = self.grant()
        extension = app.test_client()
        ref = str(uuid.uuid4())
        token = grant['token']
        first = self.send(extension, token, ref)
        self.assertEqual(first.status_code, 200, first.json)
        self.assertTrue(first.json['stored'])
        self.assertEqual(first.json['client_ref'], ref)
        retry = self.send(extension, token, ref)
        self.assertEqual(first.json, dict(id=ref, client_ref=ref, stored=True))
        self.assertEqual(retry.json, first.json)
        self.assertEqual(self.send(extension, token, ref, colour='blue').status_code, 409)
        self.assertEqual(extension.get('/api/receipts', headers={'Authorization': 'Bearer ' + token}).status_code, 401)
        self.assertEqual(extension.post('/api/receipts', headers={'Authorization': 'Bearer ' + token}).status_code, 403)
        self.assertEqual(self.send(extension, token, ref, extra=dict(trip_id=1)).status_code, 400)
        self.assertEqual(self.send(extension, token, ref, **{'Sec-Fetch-Site': 'cross-site'}).status_code, 403)
        self.assertEqual(self.send(phone, token, ref).status_code, 401)
        self.assertEqual(len(self.owner.get('/api/receipts').json), 1)
        self.assertEqual(self.call(phone, 'logout', {}).status_code, 200)
        self.assertEqual(self.send(extension, token, str(uuid.uuid4())).status_code, 401)

    def test_expired_modified_and_wrong_instance_grant(self):
        _, grant = self.grant()
        extension = app.test_client()
        ref = str(uuid.uuid4())
        token = grant['token']
        with patch('security.clock', return_value=grant['expires_at']):
            self.assertEqual(self.send(extension, token, ref).status_code, 401)
        with patch('public_release.instance_id', return_value='different-test-instance'):
            self.assertEqual(self.send(extension, token, ref).status_code, 401)
        self.assertEqual(self.send(extension, token+'bad', ref).status_code, 401)
        self.assertEqual(self.owner.get('/api/receipts').json, [])
        with app.app_context():
            db().execute('UPDATE users SET version=version+1 WHERE id=?', (grant['user_id'],))
            db().commit()
        self.assertEqual(self.send(extension, token, ref).status_code, 401)
