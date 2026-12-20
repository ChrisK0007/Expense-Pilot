"""Read-only overnight substantiation hints; never creates or caps deductions."""
from collections import defaultdict

from expense_core import allocations

MEALS = ('Breakfast', 'Lunch', 'Dinner')
ORDER = (*MEALS, 'Meals', 'Incidentals', 'Accommodation', 'Transport', 'Other costs')


def claim_review(trip, expenses, rows, overseas_days, settings, partial_days):
    """Compare like costs by travel date and category, not the overall allowance.

    A linked attachment is a prompt for human review, not proof it is sufficient.
    Keep the recorded amount and the existing forecast confirmation separate.
    """
    is_overseas = settings.get('destination_class') == 'overseas'
    employment = trip['scope'] == 'work'
    verified_allowance = (employment and trip['allowance_cents'] > 0
                          and settings.get('allowance_received') and settings.get('allowance_declared'))
    band_known = {r['date']: r for r in overseas_days}
    by_date = {r['date']: {} for r in rows}
    selections = {r['date']: r for r in settings.get('days', [])}
    partial_days = set(partial_days)
    for r in rows:
        date, kind = r['date'], r['meal']
        if kind in MEALS and is_overseas:
            # Compare overseas meals as a daily group, never using a domestic meal rate.
            daily = band_known.get(date)
            selected = selections.get(date, {})
            covered = all(selected.get(m) for m in MEALS)
            provided = any(selected.get('provided', {}).get(m) for m in MEALS)
            if covered or provided or date in partial_days:
                by_date[date]['Meals'] = dict(
                    benchmark=daily['meals_cents'] if daily and covered else None,
                    covered=covered, provided=provided, partial=date in partial_days)
            continue
        provided = selections.get(date, {}).get('provided', {}).get(kind, False)
        if r['selected'] or provided:
            by_date[date][kind] = dict(
                benchmark=r['reasonable_cents'] if r['selected'] else None,
                covered=r['selected'], provided=provided, partial=False)

    reference = {(r['date'],r['meal']):r.get('published_cents') for r in rows}
    grouped = defaultdict(list)
    for e in expenses:
        if e.get('user_id') != trip.get('user_id') or e['date'] not in by_date:
            continue
        kind = e.get('meal')
        if kind in MEALS and is_overseas:
            kind = 'Meals'
        elif kind not in (*MEALS, 'Incidentals'):
            cat = str(e.get('category') or '').strip().casefold()
            kind = {'accommodation':'Accommodation', 'transport':'Transport'}.get(cat, 'Other costs')
        grouped[e['date'],kind].append(e)
        by_date[e['date']].setdefault(kind, dict(benchmark=reference.get((e['date'],kind)), covered=False, provided=False, partial=False))

    def claimable(costs):
        return sum(allocations(e)[0 if employment else 1] for e in costs
                   if not e['reimbursed'] and e['status'] == 'ready')

    def exceeds_selected(day, kind):
        context = by_date[day][kind]
        return (context['covered'] and context['benchmark'] is not None
                and claimable(grouped[day,kind]) > context['benchmark'])

    exceeds_benchmark = any(exceeds_selected(day,kind) for day,kinds in by_date.items() for kind in kinds)
    # The domestic meal exception is meal-by-meal. If taking the full actual
    # cost above any covered meal benchmark, require evidence for all claimed meals.
    full_meal_evidence = (employment and settings.get('destination_class') in
                          ('domestic','capital','country','high_cost')
                          and any(kind in MEALS and exceeds_selected(day,kind)
                                  for day,kinds in by_date.items() for kind in kinds))

    result = []
    supported = 0
    needs_review = False
    for day, kinds in by_date.items():
        output = []
        day_supported = 0
        day_pending = False
        for kind in ORDER:
            if kind not in kinds:
                continue
            context = kinds[kind]
            costs = grouped[day,kind]
            personal_ledger = [e for e in costs if not e['reimbursed']]
            paid = sum(e['amount_cents'] for e in personal_ledger)
            all_paid = sum(e['amount_cents'] for e in costs)
            actual = claimable(costs)
            pending = any(e['status']!='ready' for e in personal_ledger)
            missing = any(e['amount_cents'] > 0 and not e.get('receipt_id') for e in personal_ledger)
            benchmark = context['benchmark']
            above = benchmark is not None and actual > benchmark
            full_meal = full_meal_evidence and kind in MEALS and actual > 0
            supported_here = False
            if not costs:
                status = 'provided' if context['provided'] else 'no_cost'
            elif not personal_ledger:
                status = 'reimbursed'
            elif any(selections.get(day, {}).get('provided', {}).get(e.get('meal')) and e['amount_cents']>0
                     for e in personal_ledger):
                status = 'provided_conflict'
            elif pending:
                status = 'unreviewed'
            elif actual <= 0:
                status = 'no_deduction'
            elif is_overseas and kind == 'Accommodation':
                status = 'overseas_accommodation_evidence' if missing else 'evidence_on_file'
                supported_here = not missing
            elif above:
                status = 'above_evidence_needed' if missing else 'above_evidence_on_file'
                supported_here = not missing
            elif full_meal:
                status = 'full_meal_evidence_needed' if missing else 'full_meal_evidence_on_file'
                supported_here = not missing
            elif not missing:
                status = 'evidence_on_file'
                supported_here = True
            elif context['partial']:
                status = 'partial_day_review'
            elif not verified_allowance:
                status = 'allowance_review' if employment and (context['covered'] or kind in (*MEALS,'Meals','Incidentals')) else 'evidence_needed'
            elif context['covered'] and benchmark is not None and 0 < actual <= benchmark:
                status = 'within_benchmark'
                supported_here = True
            else:
                status = 'evidence_needed'
            if supported_here:
                supported += actual
                day_supported += actual
            elif status not in ('provided','no_cost','reimbursed','no_deduction'):
                needs_review = day_pending = True
            output.append(dict(kind=kind, paid_cents=paid, reimbursed_cents=all_paid-paid,
                               actual_allocation_cents=actual, benchmark_cents=benchmark,
                               status=status, evidence_required=bool(above or full_meal or (is_overseas and kind=='Accommodation'))))
        if output:
            employer_meals=[m for m in MEALS if selections.get(day, {}).get('provided', {}).get(m)]
            result.append(dict(date=day, rows=output, employer_meals=employer_meals, paid_cents=sum(r['paid_cents'] for r in output),
                               actual_allocation_cents=sum(r['actual_allocation_cents'] for r in output),
                               estimate_cents=None if day_pending else day_supported))
    return dict(days=result, estimate_cents=None if needs_review else supported,
                needs_review=needs_review, exceeds_selected_benchmark=exceeds_benchmark,
                full_meal_evidence_required=full_meal_evidence)
