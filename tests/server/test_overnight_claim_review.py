"""Synthetic substantiation hints never boost spending to a benchmark or cap it."""
import unittest

from overnight_claim_review import claim_review


class ClaimReviewTest(unittest.TestCase):
    day = '2026-12-10'

    def setup_review(self, extras=(), *, allowance=True, overseas=False, selected=True, provided=None,
                     scope='work', partial=False):
        provided = provided or {}
        expenses = [dict(user_id=1, date=self.day, scope=scope, percent=100, status='ready',
                         reimbursed=False, receipt_id=None, meal='Dinner', amount_cents=6450)
                    | e for e in extras]
        trip = dict(scope=scope, user_id=1, allowance_cents=8000 if allowance else 0)
        rows = [dict(date=self.day, meal=meal, selected=selected and meal=='Dinner',
                     reasonable_cents=7765 if selected and meal=='Dinner' else 0,
                     published_cents=7765 if meal=='Dinner' and not overseas else None)
                for meal in ('Breakfast','Lunch','Dinner','Incidentals')]
        cfg = dict(destination_class='overseas' if overseas else 'domestic',
                   allowance_received=allowance, allowance_declared=allowance,
                   days=[dict(date=self.day, Breakfast=overseas and selected and not partial,
                              Lunch=overseas and selected and not partial, Dinner=selected,
                              provided=provided)])
        os_days=[dict(date=self.day, meals_cents=21500)] if overseas else []
        result=claim_review(trip, expenses, rows, os_days, cfg, [self.day] if partial else [])
        statuses={row['kind']:row for day in result['days'] for row in day['rows']}
        return result,statuses

    def test_actual_below_threshold_never_inflated(self):
        result, rows = self.setup_review([{}])
        row = rows['Dinner']
        self.assertEqual((row['paid_cents'],row['benchmark_cents'],result['estimate_cents']),(6450,7765,6450))
        self.assertEqual(row['status'],'within_benchmark')

    def test_actual_above_with_attachment_preserved_at_full_value(self):
        result, rows = self.setup_review([dict(amount_cents=9500,receipt_id='example')])
        self.assertEqual(result['estimate_cents'],9500)
        self.assertTrue(rows['Dinner']['evidence_required'])
        self.assertEqual(rows['Dinner']['status'],'above_evidence_on_file')

    def test_actual_above_without_full_evidence_is_not_capped(self):
        result, rows = self.setup_review([dict(amount_cents=4500,receipt_id='example'),dict(amount_cents=5000)])
        self.assertIsNone(result['estimate_cents'])
        self.assertEqual(rows['Dinner']['actual_allocation_cents'],9500)
        self.assertEqual(rows['Dinner']['status'],'above_evidence_needed')

    def test_domestic_lunch_headroom_does_not_offset_dinner(self):
        trip = dict(scope='work',user_id=1,allowance_cents=12000)
        cfg = dict(destination_class='domestic',allowance_received=True,allowance_declared=True)
        dinner = dict(user_id=1,date=self.day,scope='work',percent=100,status='ready',
                      reimbursed=False,receipt_id='example-dinner',meal='Dinner',amount_cents=9500)
        lunch = dict(dinner,meal='Lunch',amount_cents=2000,receipt_id=None)
        thresholds = [dict(date=self.day,meal=meal,selected=True,reasonable_cents=limit)
                      for meal,limit in [('Lunch',5535),('Dinner',7765)]]
        for receipt in [None,'example-lunch']:
            core = claim_review(trip,[dinner,dict(lunch,receipt_id=receipt)],thresholds,[],cfg,[])
            self.assertTrue(core['exceeds_selected_benchmark'])
            self.assertTrue(core['full_meal_evidence_required'])
            day = core['days'][0]
            self.assertEqual(day['actual_allocation_cents'],11500)
            self.assertEqual([r['evidence_required'] for r in day['rows']],[True,True])
            self.assertEqual(core['estimate_cents'],11500 if receipt else None)
            self.assertEqual(day['rows'][0]['status'],'full_meal_evidence_on_file' if receipt else 'full_meal_evidence_needed')

    def test_use_work_allocation_when_comparing_to_a_threshold(self):
        result, rows = self.setup_review([dict(amount_cents=9500,percent=50)])
        self.assertEqual(rows['Dinner']['paid_cents'],9500)
        self.assertEqual(result['estimate_cents'],4750)
        self.assertFalse(result['exceeds_selected_benchmark'])

    def test_unselected_rate_reference_is_not_an_exception(self):
        result, rows = self.setup_review([{}], selected=False)
        self.assertEqual(rows['Dinner']['benchmark_cents'],7765)
        self.assertEqual(rows['Dinner']['status'],'evidence_needed')
        self.assertIsNone(result['estimate_cents'])

    def test_allowance_unknown_and_business_do_not_use_employee_exception(self):
        for cfg, expected in [({'allowance':False},'allowance_review'),({'scope':'business'},'evidence_needed')]:
            result, rows = self.setup_review([{}], **cfg)
            self.assertIsNone(result['estimate_cents'])
            self.assertEqual(rows['Dinner']['status'],expected)

    def test_provided_and_reimbursed_do_not_increase_spending(self):
        result, rows = self.setup_review([dict(reimbursed=True)], selected=False, provided={'Breakfast':True})
        self.assertEqual(rows['Breakfast']['status'],'provided')
        self.assertEqual(rows['Dinner']['status'],'reimbursed')
        self.assertEqual((result['estimate_cents'],result['days'][0]['paid_cents']),(0,0))

    def test_provided_flag_with_personally_paid_cost_needs_review(self):
        result, rows = self.setup_review([{}], provided={'Dinner':True},selected=False)
        self.assertIsNone(result['estimate_cents'])
        self.assertEqual(rows['Dinner']['status'],'provided_conflict')

    def test_overseas_daily_and_accommodation_kept_separate(self):
        result, rows = self.setup_review([{},dict(meal='Lunch'),dict(meal='',category='Accommodation',amount_cents=20000)],overseas=True)
        self.assertEqual((rows['Meals']['paid_cents'],rows['Meals']['benchmark_cents']),(12900,21500))
        self.assertEqual(rows['Accommodation']['status'],'overseas_accommodation_evidence')
        self.assertIsNone(rows['Accommodation']['benchmark_cents'])
        self.assertIsNone(result['estimate_cents'])

    def test_overseas_partial_day_not_given_full_day_benchmark(self):
        result, rows = self.setup_review([{}], overseas=True,partial=True)
        self.assertIsNone(rows['Meals']['benchmark_cents'])
        self.assertEqual(rows['Meals']['status'],'partial_day_review')
        self.assertIsNone(result['estimate_cents'])

    def test_unreviewed_manual_spending_and_out_of_scope_costs(self):
        result, rows = self.setup_review([dict(status='review'),dict(user_id=99,amount_cents=100000)])
        self.assertEqual(rows['Dinner']['paid_cents'],6450)
        self.assertEqual(rows['Dinner']['status'],'unreviewed')
        self.assertIsNone(result['estimate_cents'])
