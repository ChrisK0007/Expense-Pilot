"""Synthetic regression checks for equipment evidence in annual handover revisions."""
import io
import json
import unittest
import zipfile

import test_beta15
from app import app, db, one


class HandoverEquipmentEvidenceTest(unittest.TestCase):
    def setUp(self):
        # Revision rows reference users and must be cleared before the shared fixture.
        with app.app_context():
            db().execute('DELETE FROM handover_revisions')
            db().commit()
        test_beta15.Beta15Test.setUp(self)

    def tearDown(self):
        with app.app_context():
            db().execute('DELETE FROM handover_revisions')
            db().commit()

    call = test_beta15.Beta15Test.call
    login = test_beta15.Beta15Test.login
    asset = test_beta15.Beta15Test.asset
    receipt = test_beta15.Beta15Test.receipt
    view = test_beta15.Beta15Test.view
    link = test_beta15.Beta15Test.link
    expense = test_beta15.Beta15Test.expense
    aid = test_beta15.Beta15Test.aid
    share = test_beta15.Beta15Test.share

    path = 'workflows/handover/2025/review'

    def review(self):
        response = self.owner.get('/api/' + self.path)
        self.assertEqual(response.status_code, 200, response.json)
        return response.json

    def save(self, note, state=None):
        state = self.review() if state is None else state
        return self.call(self.owner, self.path, dict(note=note, token=state['token']))

    def annual(self, aid, note, year=2025, confirmed=True):
        return self.call(self.owner, f'workflows/equipment/{aid}/year/{year}',
                         dict(version=self.view(aid)['version'], amount=200, income_use_amount=200, notes=note, confirmed=confirmed), 'PUT')

    def test_attach_export_and_unlink_without_changing_money(self):
        aid = self.asset()
        self.assertEqual(self.annual(aid, 'Reviewed calculation').status_code, 200)
        self.assertEqual(self.save('First review').json['revision'], 1)
        self.share([2025])
        rid = self.receipt()
        before = self.review()
        self.assertFalse(before['equipment_evidence_changes'])
        self.assertEqual(self.save('Unrelated inbox churn', before).status_code, 409)
        self.assertEqual(self.link(aid, receipt_id=rid).status_code, 200)
        self.assertEqual(self.save('Stale preview', before).status_code, 409)
        changed = self.review()
        self.assertEqual(changed['current'], before['current'])
        self.assertEqual(changed['changes'], [])
        self.assertEqual(changed['record_changes'], [])
        self.assertEqual(changed['equipment_evidence_changes'], [
            dict(register='receipts', id=str(aid), label='Tablet', change='added')])
        response = self.agent.get('/api/adviser/2025/export')
        self.assertEqual(response.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(response.data)) as archive:
            self.assertIn(f'originals/receipts/{rid}.bin', archive.namelist())
        self.assertEqual(self.agent.get('/api/adviser/2024/export').status_code, 403)
        self.assertEqual(self.save('New evidence', changed).json['revision'], 2)
        self.assertEqual(self.save('No change').status_code, 409)
        result = self.call(self.owner, f'workflows/equipment/{aid}/evidence',
                           dict(version=self.view(aid)['version']), 'DELETE')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(self.review()['equipment_evidence_changes'][0]['change'], 'removed')
        self.assertEqual(self.save('Evidence unlinked').json['revision'], 3)
        self.assertEqual(self.review()['history'][2]['figures'], before['current'])

    def test_note_edit_and_in_scope_purchase_receipt_only(self):
        aid = self.asset()
        self.assertEqual(self.annual(aid, 'First basis').status_code, 200)
        rid = self.receipt()
        eid = self.expense(self.owner,date='2025-10-22',amount=1799,category='Equipment',
                           work_percent=0,business_percent=100,receipt_id=rid,status='ready').json['id']
        self.assertEqual(self.link(aid, expense_id=eid).status_code, 200)
        self.assertEqual(self.save('First review').json['revision'], 1)
        self.assertEqual(self.annual(aid, 'Corrected basis').status_code, 200)
        changed = self.review()
        self.assertFalse(changed['changes'])
        self.assertEqual(changed['equipment_evidence_changes'], [
            dict(register='annual_records', id=str(aid), label='Tablet', change='updated')])
        self.assertEqual(self.save('Calculation note changed', changed).json['revision'], 2)
        self.assertEqual(self.annual(aid, 'Next year', year=2026).status_code, 200)
        # Asset version changed, but the selected year's evidence did not.
        future = self.asset(name='Future purchase', acquired='2026-10-22')
        new_original = self.receipt('blue')
        self.assertEqual(self.link(future, receipt_id=new_original).status_code, 200)
        self.assertFalse(self.review()['equipment_evidence_changes'])
        self.assertEqual(self.save('Only later FY changed').status_code, 409)
        # The effective receipt came from the linked expense, not a direct evidence slot.
        self.assertIsNone(self.view(aid)['evidence_receipt_id'])
        self.assertEqual(self.view(aid)['receipt_id'], rid)
        self.assertEqual(self.call(self.owner, f'workflows/equipment/{aid}/evidence',
                                  dict(version=self.view(aid)['version']), 'DELETE').status_code, 200)
        self.assertEqual(self.review()['equipment_evidence_changes'], [
            dict(register='receipts', id=str(aid), label='Tablet', change='removed')])

    def test_legacy_revision_kept_without_fabricating_additions(self):
        aid = self.asset()
        self.assertEqual(self.link(aid, receipt_id=self.receipt()).status_code, 200)
        self.assertEqual(self.save('First review').json['revision'], 1)
        with app.app_context():
            saved = json.loads(one('SELECT figures FROM handover_revisions WHERE year=2025')['figures'])
            del saved['equipment_evidence']
            old = json.dumps(saved,sort_keys=True)
            db().execute('UPDATE handover_revisions SET figures=? WHERE year=2025 AND revision=1',(old,))
            db().commit()
        state = self.review()
        self.assertTrue(state['equipment_evidence_baseline_pending'])
        self.assertEqual(state['equipment_evidence_changes'], [])
        self.assertEqual(self.save('Establish current equipment baseline', state).json['revision'], 2)
        self.assertFalse(self.review()['equipment_evidence_baseline_pending'])
        with app.app_context():
            self.assertEqual(one('SELECT figures FROM handover_revisions WHERE year=2025 AND revision=1')['figures'],old)
