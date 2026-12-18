/* Overnight records remain separate from ordinary expense claims. */
const Overnights=(()=>{
 const meals=['Breakfast','Lunch','Dinner','Incidentals'];
 const isOvernight=e=>Boolean(e.trip_id||e.meal||e.category==='Meals');
 async function addActual(id,returnToReview=false,chosenDay=null){
  await refresh();
  const t=T.find(t=>t.id===id);if(!t||!editor())return;
  const existing=E.filter(e=>e.trip_id===id),clientRef=crypto.randomUUID?crypto.randomUUID():([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));let pending=null;
  modal('Log actual trip cost — no receipt needed to save',`<p>${esc(t.location)} · ${esc(dateAU(t.start))} – ${esc(dateAU(t.end))}</p><p>For domestic or overseas overnight travel. Enter what you actually spent, not an allowance or an ATO reasonable amount. Saving a record without an attachment does not establish a receipt exemption or a tax deduction.</p><p class="footnote">Employee allowance exceptions depend on the allowance, eligible actual costs and applicable reasonable amounts. Overseas accommodation still requires written evidence. Business / ABN travel has different record-keeping rules. Keep any available evidence; you can add it later.</p><details><summary>Already recorded for this trip (${existing.length})</summary>${existing.length?'<ul>'+existing.map(e=>`<li>${esc(dateAU(e.date))} · ${esc(e.merchant)} · ${money(e.amount_cents)} · ${e.receipt_id?'Receipt attached':'No receipt attached'}</li>`).join('')+'</ul>':'<p>No recorded costs.</p>'}<p>Use the existing expense if a receipt or bank transaction already records this cost.</p></details><form id="manual-trip-cost"><div class="grid2">${field('Merchant / payee','manual_merchant','text','','required maxlength="200"')}${field('Cost date','manual_date','date',chosenDay||t.start,'required')}${select('Cost type','manual_kind',[...meals.map(m=>[m,m]),['Accommodation','Accommodation'],['Transport','Transport'],['Other','Other trip cost']],'Dinner')}${field('Actual amount paid (AUD)','manual_amount','number','','required min="0.01" step="0.01"')}</div><details><summary>Foreign currency (optional)</summary><p>Totals use the AUD amount above. Enter your actual conversion or card-statement amount; no exchange rate is looked up automatically.</p><div class="grid2">${field('Original currency code','manual_currency','text','','pattern="[A-Za-z]{3}" maxlength="3" placeholder="e.g. USD"')}${field('Original amount paid','manual_original','number','','min="0.0001" step="any"')}</div>${field('Conversion source / rate / date (optional)','manual_conversion','text','','maxlength="500"')}</details><div class="field"><label for="manual_notes">Notes / evidence basis (optional)</label><textarea id="manual_notes" name="manual_notes" maxlength="2000"></textarea></div><label class="check"><input type="checkbox" name="manual_reimbursed">Reimbursed — exclude from allocated amount</label><p class="footnote">Saved as To review. Allowances and reasonable-amount comparisons stay separate; no tax claim is confirmed by saving.</p><button type="submit">Save actual cost</button></form>`);
  const conversion=Currency.mount($('#manual-trip-cost'),{amount:$('#manual_amount'),date:$('#manual_date')});
  formHandler('#manual-trip-cost',async(d,f)=>{
   const when=dateValue(f.elements.manual_date);if(when<t.start||when>t.end)throw Error('Choose a cost date within this trip.');
   const currency=d.manual_currency.trim().toUpperCase(),original=d.manual_original;
   if(Boolean(currency)!==Boolean(original))throw Error('Enter both the original currency and amount, or leave both blank.');
   const notes=[d.manual_notes.trim(),currency?`Original payment: ${original} ${currency}. AUD paid: ${d.manual_amount}.`:null,d.manual_conversion.trim()?`Conversion basis: ${d.manual_conversion.trim()}`:null].filter(Boolean).join('\n');
   const data={...conversion.payload(),client_ref:clientRef,trip_id:id,date:when,merchant:d.manual_merchant.trim(),amount:d.manual_amount,scope:t.scope,percent:t.scope==='personal'?0:100,category:meals.includes(d.manual_kind)?'Meals':d.manual_kind,meal:meals.includes(d.manual_kind)?d.manual_kind:'',status:'review',receipt_id:null,reimbursed:f.elements.manual_reimbursed.checked,notes};
   if(pending&&JSON.stringify(data)!==JSON.stringify(pending))throw Error('The earlier save may have completed. Retry the same details or close this form and check the trip before adding another cost.');
   if(!pending&&existing.some(e=>e.date===when&&e.amount_cents===Math.round(Number(d.manual_amount)*100)&&e.merchant.trim().toLowerCase()===data.merchant.toLowerCase())&&!confirm('A matching cost is already recorded for this trip. Add this only if it is a separate payment. Continue?'))return;
   pending=data;await api('expenses',pending);if(!returnToReview)$('#modal').close();await refresh();if(page==='trips')tripResults();if(returnToReview)await view(id,when);toast('Actual trip cost saved for review.');
  });
 }
 const claimLabels={
  provided:'Provided by employer',no_cost:'No expense logged',reimbursed:'Reimbursed · excluded',
  provided_conflict:'Check payer and logged cost',unreviewed:'Review logged expense',no_deduction:'No deductible allocation',
  overseas_accommodation_evidence:'Written evidence needed',evidence_on_file:'Attachment on file · verify',
  above_evidence_needed:'Above benchmark · evidence required',above_evidence_on_file:'Above benchmark · verify full evidence',
  full_meal_evidence_needed:'Full meal claim · evidence required',full_meal_evidence_on_file:'Full meal claim · verify evidence',
  partial_day_review:'Partial day · review',allowance_review:'Check allowance or keep evidence',
  within_benchmark:'Within reasonable amount',evidence_needed:'Evidence required'
 };
 const needsReview=new Set(['provided_conflict','unreviewed','overseas_accommodation_evidence','above_evidence_needed','full_meal_evidence_needed','partial_day_review','allowance_review','evidence_needed']);
 const reviewTable=day=>day?`
  <div class="table-wrap"><table class="overnight-claim-table"><thead><tr><th scope="col">Expense</th><th scope="col">You paid</th><th scope="col">ATO reasonable</th><th scope="col">Claim check</th></tr></thead>
  <tbody>${day.rows.map(r=>`<tr><th scope="row">${esc(r.kind)}</th><td><strong>${money(r.paid_cents)}</strong>${r.reimbursed_cents?'<small>'+money(r.reimbursed_cents)+' reimbursed</small>':''}</td>
    <td>${r.benchmark_cents==null?'—':money(r.benchmark_cents)}</td>
    <td><span class="pill ${needsReview.has(r.status)?'review':r.status==='within_benchmark'?'business':''}">${esc(claimLabels[r.status]||'Review')}</span></td></tr>`).join('')}</tbody></table></div><p class="footnote overnight-day-estimate">Day estimate: <strong>${day.estimate_cents==null?'Needs review':money(day.estimate_cents)}</strong> · Actual costs, not an automatic claim</p>${day.employer_meals?.length?'<p class="footnote">Employer-provided: '+esc(day.employer_meals.join(', '))+'</p>':''}`:'<p class="empty">No costs or covered meals recorded for this day.</p>';
 async function view(id,chosenDay=null){
  const t=T.find(t=>t.id===id),c=await api(`trips/${id}/overnight`),s=c.settings||{};
  const selected=new Map((s.days||[]).map(d=>[d.date,d]));
  const days=[...new Set(c.rows.map(r=>r.date))];
  const custom=s.custom_rates||{};
  const normal=value=>String(value).trim().toLowerCase();
  const matches=(value,location)=>normal(value)===normal(location)||normal(value.replace(/ \(.*\)$/,''))===normal(location.split(',')[0]);
  const locality=c.destinations.domestic.find(name=>matches(name,t.location));
  const country=c.destinations.overseas.find(name=>matches(name,t.location)||normal(name)===normal(t.location.split(',').at(-1)));
  const type=s.destination_class||(locality?'domestic':country?'overseas':'');
  const choices=c.destinations[type]||[];
  const salaryYears=Object.entries(c.salary_context.years),employers=c.salary_context.employers;
  const employer=s.employer||(employers.length===1?employers[0].name:'');
  const employment=t.scope==='work';
  const salaryFields=`${employment?`${field('Employer (for saved salary bands)','overnight_employer','text',employer,'list="overnight-employers" maxlength="200" autocomplete="off"')}<datalist id="overnight-employers">${employers.map(e=>`<option value="${esc(e.name)}"></option>`).join('')}</datalist>`:''}
   ${salaryYears.map(([year,bands])=>select('ATO salary band · FY '+year+'–'+String(Number(year)+1).slice(-2),'salary_band_'+year,
     [['','Choose a salary band'],...bands.map((band,i)=>[i,band])],s.salary_bands?.[year]??'')).join('')}
   ${field('Annual salary excluding allowances (AUD)','salary','number',s.salary_cents?s.salary_cents/100:'','min="0.01" step="0.01"')}
   ${employment&&salaryYears.length?`<label class="check"><input type="checkbox" name="remember_salary"> Use as the default for this employer and financial year</label><p class="footnote" id="overnight-salary-source" aria-live="polite"></p>`:''}`;

  const review=c.claim_review||{days:[],estimate_cents:null,needs_review:false};
  const nightCount=Math.round((Date.parse(t.end)-Date.parse(t.start))/86400000);
  const selectedDay=days.includes(chosenDay)?chosenDay:(review.days[0]?.date||days[0]);
  const group=review.days.find(day=>day.date===selectedDay);
  const amount=c.claim_current?money(c.claim_cents):review.needs_review?'Needs review':
    review.estimate_cents>0?money(review.estimate_cents):'No amount yet';
  const detail=c.claim_current?'Included in tax forecast':review.needs_review?
    (c.claim_cents>0?money(c.claim_cents)+' in reviewed actual costs':'Check costs and evidence'):'Not included until confirmed';
  const allowance=c.allowance_cents>0?money(c.allowance_cents):'Not recorded';
  const allowanceDetail=s.allowance_received?'Allowance marked received':'Check against your payslip or employer record';
  modal('Overnight spending & allowances',`
   <div class="overnight-review-title"><div><h3>${esc(t.location)}</h3><p class="muted">${esc(dateAU(t.start))} – ${esc(dateAU(t.end))} · ${nightCount} ${nightCount===1?'night':'nights'} · ${employment?'Employment':'Business'}</p></div>
   ${editor()?'<button type="button" class="secondary" id="log-actual-trip-cost">Log actual cost (no receipt)</button>':''}</div>
   <div class="cards overnight-review-metrics">
    <section class="card"><div class="label">Spent out of pocket</div><div class="metric">${money(c.actual_cents-c.reimbursed_cents)}</div><small>AUD · whole trip</small></section>
    <section class="card"><div class="label">Employer allowance</div><div class="metric">${employment?allowance:'Not applicable'}</div><small>${employment?allowanceDetail:'Business expenses are reviewed separately'}</small></section>
    <section class="card feature"><div class="label">${c.claim_current?'Confirmed actual costs':'Estimated deduction'}</div><div class="metric">${amount}</div><small>${detail}</small></section>
   </div>
   <section class="overnight-review-costs" aria-label="Costs and ATO comparison">
    <div class="overnight-review-title"><h3>Overnight costs</h3>${days.length>1?select('Travel day','overnight-review-day',days.map(date=>[date,dateAU(date)]),selectedDay):''}</div>
    <div id="overnight-review-rows">${reviewTable(group)}</div>
    ${c.reasonable_cents===null?'<p class="footnote">Choose a destination and salary band, then select the covered meals and days to see the ATO figures.</p>':`<p class="footnote">ATO amount for selected meals/days: <strong>${money(c.reasonable_cents)}</strong> · ${esc(c.sources.join(' · '))}</p>`}
    ${review.full_meal_evidence_required?'<p class="notice">One or more domestic meals exceed the ATO benchmark. Keep written evidence for all meals in the full claim; unused amounts for other meals do not offset it.</p>':''}
    <p class="footnote">Compare domestic meals individually, and overseas meals by day. ATO figures aren’t automatic deductions or caps. If you claim above them, keep evidence for the full claim, not just the difference. Overseas accommodation needs written evidence.</p>
    ${c.claim_stale?'<p class="notice">Trip records changed. Confirm the eligible costs again to include them in the forecast.</p>':''}
   </section>
   <form id="overnight-comparison"><details class="overnight-claim-settings" ${!s.destination_class||c.reasonable_cents===null?'open':''}>
   <summary>Allowance, ATO settings & covered meals</summary>
   <div class="grid2">${salaryFields}${select('Destination type','destination_class',[['','Choose a destination'],['domestic','Australian locality'],['overseas','Overseas country'],['capital','Australian capital city (legacy)'],['high_cost','High-cost country centre (legacy)'],['country','Other Australian country centre (legacy)'],['custom','Custom verified amounts']],type)}
   <div id="overnight-destination-field">${select('Destination','overnight_destination',[['','Choose a location'],...choices.map(v=>[v,v])],s.destination||locality||country||'')}</div>
   ${employment?field('Allowance received (AUD)','allowance_amount','number',c.allowance_cents?c.allowance_cents/100:'','min="0" max="10000000" step="0.01"'):''}
   </div>
   <p class="footnote">Choose the applicable annual salary band, excluding allowances (full-time equivalent if part-time). Check only what you paid for yourself and your allowance covers. Use <strong>Provided</strong> for meals paid by your employer. Incidentals may apply on covered part days.</p>
   ${employment?`<label class="check"><input type="checkbox" name="allowance_received" ${s.allowance_received?'checked':''}> Genuine employer allowance received</label><label class="check"><input type="checkbox" name="allowance_declared" ${s.allowance_declared?'checked':''}> Allowance included in assessable income</label>`:''}
   <details ${s.destination_class==='custom'?'open':''}><summary>Custom verified amounts (used only with Custom destination)</summary><div class="grid2">${meals.map(m=>field(m+' daily AUD','rate_'+m,'number',(custom[m]||0)/100,'min="0" step="0.01"')).join('')}</div>${field('Source, destination and financial year','source','text',s.source||'')}</details>
   <div class="table-wrap"><table class="overnight-meal-grid"><thead><tr><th>Date</th>${meals.map(m=>`<th>${m}</th>`).join('')}</tr></thead><tbody>${days.map((day,i)=>`<tr><td>${esc(dateAU(day))}</td>
   ${meals.map((m,j)=>`<td><label><input aria-label="${esc(day+' '+m)}" type="checkbox" name="day_${i}_${m}" ${selected.get(day)?.[m]?'checked':''}> Covered</label>${employment&&j<3?`<label><input aria-label="${esc(day+' '+m+' provided by employer')}" type="checkbox" name="provided_${i}_${m}" ${selected.get(day)?.provided?.[m]?'checked':''}> Provided</label>`:''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
   <p class="footnote"><a href="https://www.ato.gov.au/law/view/document?DocID=TXD/TD20264/NAT/ATO/00001" target="_blank" rel="noopener noreferrer">ATO TD 2026/4</a> · <a href="https://www.ato.gov.au/law/view/document?DocID=TXD/TD20254/NAT/ATO/00001" target="_blank" rel="noopener noreferrer">ATO TD 2025/4</a></p></details>
   ${t.scope!=='personal'&&c.claim_cents>0?`<div class="notice"><strong>Reviewed actual costs: ${money(c.claim_cents)}</strong><label class="check"><input type="checkbox" name="confirm_claim" ${c.claim_current?'checked':''}> Include eligible actual costs in the forecast. I paid them, was not reimbursed, and have the required evidence or a documented basis for an exception.</label></div>`:''}
   ${editor()?'<div class="modal-footer"><button type="submit">Save trip review</button></div>':''}</form>`);
  const daySwitch=$('#overnight-review-day');
  if(daySwitch)daySwitch.onchange=()=>{$('#overnight-review-rows').innerHTML=reviewTable(review.days.find(d=>d.date===daySwitch.value));};
  if(editor())bind('#log-actual-trip-cost',()=>addActual(id,true,daySwitch?.value||selectedDay).catch(e=>toast(e.message)));
  const destination=$('#overnight_destination'),typeControl=$('#destination_class');
  const setupDestination=()=>{
   const values=c.destinations[typeControl.value]||[],prior=destination.value;
   $('#overnight-destination-field').hidden=!values.length;
   destination.required=Boolean(values.length);
   destination.innerHTML='<option value="">Choose a location</option>'+values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
   if(values.includes(prior))destination.value=prior;
  };
  typeControl.onchange=setupDestination;setupDestination();
  const form=$('#overnight-comparison'),employerInput=form.elements.overnight_employer;
  for(const [i] of days.entries())for(const m of meals.slice(0,3)){
   const paid=form.elements[`day_${i}_${m}`],provided=form.elements[`provided_${i}_${m}`];
   if(provided){provided.onchange=()=>{if(provided.checked)paid.checked=false;};paid.onchange=()=>{if(paid.checked)provided.checked=false;};}
  }
  const bands=salaryYears.map(([year])=>[year,form.elements['salary_band_'+year]]);
  const remember=form.elements.remember_salary;
  function populateBands(initial){
   const profile=employers.find(e=>normal(e.name)===normal(employerInput?.value||''));
   if(!remember)return;
   let suggested=false,previous=false;
   for(const [year,control] of bands){
    if(initial&&(s.salary_bands?.[year]!==undefined||s.salary_cents))continue;
    const saved=profile?.saved[year],suggestion=profile?.suggested[year];
    control.value=saved??suggestion??'';
    previous||=saved!==undefined;
    suggested||=saved===undefined&&suggestion!==undefined;
   }
   remember.disabled=!employerInput.value.trim();
   remember.checked=!remember.disabled&&bands.some(([year])=>profile?.saved[year]===undefined);
   $('#overnight-salary-source').textContent=suggested?'Suggested from an annual base salary on a reviewed payslip. Check the band before saving.':
    previous?'Using the saved band for this employer. You can change it for this trip.':'';
  }
  if(employerInput)employerInput.onchange=()=>populateBands(false);
  for(const [,control] of bands)control.onchange=()=>{form.elements.salary.value='';};
  populateBands(true);

  if(!editor())$('#overnight-comparison').querySelectorAll('input,select').forEach(e=>e.disabled=true);
  else formHandler('#overnight-comparison',async d=>{
   const f=$('#overnight-comparison');
   const salary_bands=Object.fromEntries(bands.filter(([,control])=>control.value!=='').map(([year,control])=>[year,Number(control.value)]));
   const payload={version:c.version,salary:d.salary,salary_bands,employer:d.overnight_employer||'',
    remember_salary:Boolean(remember?.checked&&!remember.disabled&&(d.salary||Object.keys(salary_bands).length)),destination_class:d.destination_class,destination:d.overnight_destination,confirm_claim:f.elements.confirm_claim?.checked??false,source:d.source,
    ...(employment?{allowance_amount:d.allowance_amount}:{}),allowance_received:f.elements.allowance_received?.checked??false,allowance_declared:f.elements.allowance_declared?.checked??false,
    custom_rates:Object.fromEntries(meals.map(m=>[m,d['rate_'+m]])),
    days:days.map((date,i)=>({date,...Object.fromEntries(meals.map(m=>[m,f.elements[`day_${i}_${m}`].checked])),
     provided:Object.fromEntries(meals.slice(0,3).map(m=>[m,f.elements[`provided_${i}_${m}`]?.checked??false]))}))};
   const displayed=daySwitch?.value||selectedDay;
   await api(`trips/${id}/overnight`,payload,'PUT');await refresh();if(page==='trips')tripResults();await view(id,displayed);toast('Comparison saved');
  });
 }
 return {isOvernight,view,addActual};
})();
