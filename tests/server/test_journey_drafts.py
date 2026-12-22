"""Backup is private, reversible before confirmation and invisible to accounting."""
import copy
import unittest
from uuid import uuid4
import test_app as base
from app import app, db


class Backups(unittest.TestCase):
    call = base.AppTest.call
    login = base.AppTest.login

    def setUp(self):
        base.AppTest.setUp(self)
        vid = self.call(self.owner, 'vehicles', {'name':'Car'}).json['id']
        self.key = str(uuid4())
        self.path = 'journey-drafts/' + self.key
        self.item = dict(client_ref=self.key.upper(), version=str(uuid4()), scope='work', percent=100,
                         vehicle_id=vid, date='2026-10-12', distance='8.424', purpose='', origin='Base',
                         destination='Airport', date_timezone='Australia/Brisbane', check_route=True,
                         started_at=1791748800, ended_at=1791749400,
                         route=dict(version=1, interrupted=True, recorded=[[dict(latitude=-26.6, longitude=153.1)]], planned=[]))

    def put(self, item=None):
        return self.call(self.owner, self.path, self.item if item is None else item, 'PUT')

    def test_retry_restore_and_account_isolation(self):
        self.assertTrue(self.owner.get('/api/session').json['capabilities']['journey_drafts'])
        receipt = self.put()
        self.assertEqual(receipt.status_code, 200, receipt.json)
        self.assertTrue(receipt.json['route_saved'])
        self.assertEqual(self.put().json, receipt.json)
        self.assertEqual(self.owner.get('/api/vehicle-journeys').json, [])
        self.assertNotIn(b'Airport', self.owner.get('/api/vehicle-journeys?format=csv').data)
        summaries = self.owner.get('/api/journey-drafts').json
        self.assertEqual(len(summaries), 1)
        self.assertNotIn('route', summaries[0])
        self.assertEqual(summaries[0]['distance_m'],8424)
        other = app.test_client()
        self.assertEqual(other.get('/api/'+self.path).status_code,401)
        self.login(other,'owner@example.test','Owner-password-123')
        self.assertEqual(other.get('/api/'+self.path).json,dict(summaries[0],route=self.item['route']))
        self.assertEqual(self.agent.get('/api/'+self.path).status_code,403)
        self.assertEqual(self.call(self.agent,self.path,self.item,'PUT').status_code,403)
        self.assertEqual(self.call(self.owner,'vehicles/'+str(self.item['vehicle_id']),{},'DELETE').status_code,409)

    def test_edit_conflict_atomic_web_review_and_late_retry(self):
        self.assertEqual(self.put().status_code,200)
        self.assertEqual(self.put(dict(self.item, origin='Changed')).status_code,409)
        updated = dict(self.item, draft_version=self.item['version'], version=str(uuid4()), origin='Home')
        self.assertEqual(self.put(updated).status_code,200)
        self.assertEqual(self.put(updated).status_code,200)
        self.assertEqual(self.put().status_code,409)
        confirmed = dict(updated, purpose='Visit', from_backup=True)
        confirmed.pop('route')
        self.assertEqual(self.call(self.owner,'vehicle-journeys',confirmed).status_code,409)
        confirmed.update(draft_version=updated['version'])
        self.assertEqual(self.call(self.owner,'vehicle-journeys',confirmed).status_code,400)
        confirmed['route_checked'] = True
        self.assertEqual(self.call(self.owner,'vehicle-journeys',dict(confirmed,purpose='')).status_code,400)
        self.assertEqual(len(self.owner.get('/api/journey-drafts').json),1)
        result=self.call(self.owner,'vehicle-journeys',confirmed)
        self.assertEqual(result.status_code,200,result.json)
        self.assertEqual(self.owner.get('/api/journey-drafts').json,[])
        self.assertEqual(self.owner.get('/api/journey-drafts?closed=1').json[0]['state'],'reviewed')
        self.assertEqual(self.put(updated).status_code,409)
        self.assertEqual(self.call(self.owner,'vehicle-journeys',confirmed).status_code,409)
        saved = self.owner.get('/api/vehicle-journeys').json
        self.assertEqual(len(saved),1)
        self.assertEqual(saved[0]['review_confirmed'],1)
        self.assertEqual(saved[0]['started_at'], self.item['started_at'])
        self.assertEqual(self.owner.get('/api/vehicle-journeys/'+str(saved[0]['id'])).json['route'],self.item['route'])
        with app.app_context():
            self.assertEqual(tuple(db().execute('SELECT details,route_json FROM journey_drafts').fetchone()),(None,None))

    def test_iphone_first_review_and_lost_ack(self):
        self.assertEqual(self.put().status_code,200)
        final=dict(self.item,pending_version=self.item['version'],purpose='Test',distance='9.007')
        result=self.call(self.owner,'vehicle-journeys',final)
        self.assertEqual(result.status_code,200,result.json)
        self.assertEqual(self.call(self.owner,'vehicle-journeys',final).json,result.json)
        self.assertEqual(self.owner.get('/api/vehicle-journeys').json[0]['distance_m'],9007)
        self.assertEqual(self.owner.get('/api/journey-drafts').json,[])
        self.assertEqual(self.put().status_code,409)

    def test_discard_and_invalid_backups(self):
        bad=copy.deepcopy(self.item)
        bad['route']['recorded'][0][0]['latitude']=95
        self.assertEqual(self.put(bad).status_code,400)
        self.assertEqual(self.put(dict(self.item, raw_fix='private')).status_code,400)
        self.assertEqual(self.put(dict(self.item, distance='0')).status_code,200)
        delete=dict(draft_version=self.item['version'])
        self.assertEqual(self.call(self.owner,self.path,{},'DELETE').status_code,409)
        for _ in range(2):
            self.assertEqual(self.call(self.owner,self.path,delete,'DELETE').status_code,200)
        self.assertEqual(self.owner.get('/api/'+self.path).status_code,404)
        self.assertEqual(self.put().status_code,409)
        self.assertEqual(self.call(self.owner,'vehicle-journeys',dict(self.item,purpose='Training',**delete)).status_code,409)
        self.assertEqual(self.owner.get('/api/vehicle-journeys').json,[])
