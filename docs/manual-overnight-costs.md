# Manual domestic and overseas overnight costs

Open **Overnight spending**, create or select a trip, then choose **Log actual cost (no receipt)**. The same action is available from **Spending & allowances**. Enter the payment's date, merchant, cost type and actual AUD amount. Notes, evidence basis and original foreign-currency details are optional. Legacy free-text foreign-payment details remain in notes. The shared conversion control can now look up and preview a rate; explicit review is required and saved conversions stay frozen. See [currency conversion](currency-conversion.md).

Costs use the existing expense ledger and start as **To review**. Reopen the existing record to edit it or attach evidence later. Check existing receipts and bank-linked expenses before adding a payment again. The form shows recorded trip costs and warns about matching date/merchant/amount records. Retrying an unchanged save in the same form uses the existing durable request reference. A changed uncertain request is stopped so the trip can be checked first.

Saving without an attachment is a logging feature, not a declaration that a receipt is unnecessary for tax. Actual costs, allowances and ATO reasonable amounts remain separate. A saved manual cost does not automatically confirm a deduction. Existing trip claim-review controls remain unchanged.

For employees, travel-allowance record-keeping exceptions depend on the applicable allowance, eligible expenses actually incurred and reasonable amounts. Overseas accommodation requires written evidence. Business/ABN travel follows different rules; the employee allowance exception must not be assumed. See the [ATO travel-allowance record-keeping guidance](https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/work-related-deductions/cars-transport-and-travel/overnight-travel-expenses-and-allowances/travel-allowances-for-overnight-travel/record-keeping-exceptions-for-travel-allowance-expenses) (checked 28 November 2026). Domestic meals are assessed individually; unused meal amounts do not offset another meal. Overseas food and drink use daily totals, while incidentals are separately daily, including eligible partial first/last days. Comparisons do not establish eligibility and never cap recorded actual spending. This change does not modify tax rates or determine a user's eligibility.

Beta.14 includes migration m042 for optional currency snapshots, history and a server-side public-rate cache; existing records are not revalued. No separate rate-service container, iOS release or live deployment is included.

Currency conversion is now available through the shared reviewed conversion control; see [currency conversion](currency-conversion.md). The earlier optional free-text foreign-payment notes remain compatible and are not automatically reinterpreted.


## Overnight claim review

Open **Spending & allowances** from an overnight trip. The summary separates your actual out-of-pocket costs, the employer allowance you entered, and the estimated deduction or items needing review. Choose a travel day to compare the amounts side by side. Log a cost without leaving this review, or expand **Allowance, ATO settings & covered meals** to record the allowance, choose the applicable ATO salary band and mark employer-provided meals separately. Unreviewed costs stay in the normal expense review queue.

The ATO reasonable amount is a substantiation threshold where the expense and allowance qualify. Spending less does not create a larger deduction; spending more does not cap the actual amount, but the full claim needs the required evidence. Unused domestic meal thresholds do not offset other meals. For example, if you spent A$20 on lunch against A$55.35 and A$95 on dinner against A$77.65, the full A$115 meal claim needs written evidence for both meals, even though A$115 is less than the two thresholds added together. Overseas meal comparisons use daily amounts, not domestic per-meal rates; a partial meal day needs review. Overseas accommodation does not use the reasonable-amount exception. An attachment on file is not a determination that the evidence is sufficient.

The summary does not post a tax deduction, alter an expense or treat an allowance as tax-free. Only the existing explicit confirmation includes reviewed actual costs in the forecast. Check the relevant [ATO determination](https://www.ato.gov.au/law/view/document?docid=TXD%2FTD20264%2FNAT%2FATO%2F00001) and your employer evidence or tax adviser where needed.

## Cases to review manually

- A trip uses one destination country for its reference figures. For trips crossing countries, do not assume the displayed benchmark is correct for every day; check the applicable reference and retain the underlying expenses for review.
- The reimbursement checkbox applies to the whole manual charge. If only part was repaid, keep the original payment and reimbursement evidence separately for review rather than marking the entire amount reimbursed or treating the repayment as an allowance.
