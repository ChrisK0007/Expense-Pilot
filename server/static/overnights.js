/* Overnight records remain separate from ordinary expense claims. */
const Overnights=(()=>{
 const meals=['Breakfast','Lunch','Dinner','Incidentals'];
 const isOvernight=e=>Boolean(e.trip_id||e.meal||e.category==='Meals');
 async function addActual(id){
  await refresh();
  const t=T.find(t=>t.id===id);if(!t||!editor())return;
  const existing=E.filter(e=>e.trip_id===id),clientRef=crypto.randomUUID?crypto.randomUUID():([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));let pending=null;
  modal('Log actual trip cost — no receipt needed to save',`<p>${esc(t.location)} · ${esc(dateAU(t.start))} – ${esc(dateAU(t.end))}</p><p>For domestic or overseas overnight travel. Enter what you actually spent, not an allowance or an ATO reasonable amount. Saving a record without an attachment does not establish a receipt exemption or a tax deduction.</p><p class="footnote">Employee allowance exceptions depend on the allowance, eligible actual costs and applicable reasonable amounts. Overseas accommodation still requires written evidence. Business / ABN travel has different record-keeping rules. Keep any available evidence; you can add it later.</p><details><summary>Already recorded for this trip (${existing.length})</summary>${existing.length?'<ul>'+existing.map(e=>`<li>${esc(dateAU(e.date))} · ${esc(e.merchant)} · ${money(e.amount_cents)} · ${e.receipt_id?'Receipt attached':'No receipt attached'}</li>`).join('')+'</ul>':'<p>No recorded costs.</p>'}<p>Use the existing expense if a receipt or bank transaction already records this cost.</p></details><form id="manual-trip-cost"><div class="grid2">${field('Merchant / payee','manual_merchant','text','','required maxlength="200"')}${field('Cost date','manual_date','date',t.start,'required')}${select('Cost type','manual_kind',[...meals.map(m=>[m,m]),['Accommodation','Accommodation'],['Transport','Transport'],['Other','Other trip cost']],'Dinner')}${field('Actual amount paid (AUD)','manual_amount','number','','required min="0.01" step="0.01"')}</div><details><summary>Foreign currency (optional)</summary><p>Totals use the AUD amount above. Enter your actual conversion or card-statement amount; no exchange rate is looked up automatically.</p><div class="grid2">${field('Original currency code','manual_currency','text','','pattern="[A-Za-z]{3}" maxlength="3" placeholder="e.g. USD"')}${field('Original amount paid','manual_original','number','','min="0.0001" step="any"')}</div>${field('Conversion source / rate / date (optional)','manual_conversion','text','','maxlength="500"')}</details><div class="field"><label for="manual_notes">Notes / evidence basis (optional)</label><textarea id="manual_notes" name="manual_notes" maxlength="2000"></textarea></div><label class="check"><input type="checkbox" name="manual_reimbursed">Reimbursed — exclude from allocated amount</label><p class="footnote">Saved as To review. Allowances and reasonable-amount comparisons stay separate; no tax claim is confirmed by saving.</p><button type="submit">Save actual cost</button></form>`);
  const conversion=Currency.mount($('#manual-trip-cost'),{amount:$('#manual_amount'),date:$('#manual_date')});
  formHandler('#manual-trip-cost',async(d,f)=>{
   const when=dateValue(f.elements.manual_date);if(when<t.start||when>t.end)throw Error('Choose a cost date within this trip.');
   const currency=d.manual_currency.trim().toUpperCase(),original=d.manual_original;
   if(Boolean(currency)!==Boolean(original))throw Error('Enter both the original currency and amount, or leave both blank.');
   const notes=[d.manual_notes.trim(),currency?`Original payment: ${original} ${currency}. AUD paid: ${d.manual_amount}.`:null,d.manual_conversion.trim()?`Conversion basis: ${d.manual_conversion.trim()}`:null].filter(Boolean).join('\n');
   const data={...conversion.payload(),client_ref:clientRef,trip_id:id,date:when,merchant:d.manual_merchant.trim(),amount:d.manual_amount,scope:t.scope,percent:t.scope==='personal'?0:100,category:meals.includes(d.manual_kind)?'Meals':d.manual_kind,meal:meals.includes(d.manual_kind)?d.manual_kind:'',status:'review',receipt_id:null,reimbursed:f.elements.manual_reimbursed.checked,notes};
   if(pending&&JSON.stringify(data)!==JSON.stringify(pending))throw Error('The earlier save may have completed. Retry the same details or close this form and check the trip before adding another cost.');
   if(!pending&&existing.some(e=>e.date===when&&e.amount_cents===Math.round(Number(d.manual_amount)*100)&&e.merchant.trim().toLowerCase()===data.merchant.toLowerCase())&&!confirm('A matching cost is already recorded for this trip. Add this only if it is a separate payment. Continue?'))return;
   pending=data;await api('expenses',pending);$('#modal').close();await refresh();render();toast('Actual trip cost saved for review.');
  });
 }
 async function view(id){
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

  modal('Overnight spending & allowances',`<p>${esc(t.location)} · ${esc(dateAU(t.start))} – ${esc(dateAU(t.end))}</p><div class="cards"><div class="card"><div class="label">Actual trip spending</div><div class="metric">${money(c.actual_cents)}</div></div><div class="card"><div class="label">Employer allowance received</div><div class="metric">${money(c.allowance_cents)}</div></div><div class="card"><div class="label">Allowance less unreimbursed spending</div><div class="metric">${money(c.allowance_less_spending_cents)}</div></div></div><div class="notice">${esc(c.notice)}</div><p>Recorded unreimbursed allocation: <strong>${money(c.recorded_unreimbursed_cents)}</strong>. ${c.claim_current?'Confirmed actual costs are included in the tax forecast.':c.claim_stale?'Trip records changed. Review the costs before including them again.':'Review and confirm eligible actual costs to include them in the forecast.'}</p>${c.reasonable_cents===null?'<p>Set the destination, salary and covered meals to see a comparison. Unsupported years can use verified custom amounts.</p>':`<p>ATO amount for selected meals/days: <strong>${money(c.reasonable_cents)}</strong> · Comparable recorded spending: <strong>${money(c.comparable_cents)}</strong> · ${c.over_benchmark_cents>0?'Above':'Below'} benchmark: <strong>${money(Math.abs(c.over_benchmark_cents))}</strong></p>`}${c.unclassified_cents?`<p>${money(c.unclassified_cents)} has no meal type and is excluded from the meal comparison.</p>`:''}<p class="footnote">Comparison only — this total does not establish a record-keeping exception. Domestic meals are assessed individually: unused lunch amounts do not offset dinner. Overseas meals use a daily total; incidentals are assessed separately by day, including eligible partial first and last days. Actual spending is retained in full, without an automatic cap or claim.</p>
   ${c.overseas_days.length?`<section class="card"><h3>Overseas daily amounts</h3>${c.overseas_days.map(d=>`<p>${dateAU(d.date)} · Group ${d.group} · Meals ${money(d.meals_cents)} · Incidentals ${money(d.incidentals_cents)}</p>`).join('')}${c.partial_days.length?'<p class="footnote">Partial meal days need a separate review. A full-day meal amount is not used for the comparison.</p>':''}</section>`:''}<form id="overnight-comparison"><div class="grid2">${salaryFields}${select('Destination type','destination_class',[['','Choose a destination'],['domestic','Australian locality'],['overseas','Overseas country'],['capital','Australian capital city (legacy)'],['high_cost','High-cost country centre (legacy)'],['country','Other Australian country centre (legacy)'],['custom','Custom verified amounts']],type)}
  <div id="overnight-destination-field">${select('Destination','overnight_destination',[['','Choose a location'],...choices.map(v=>[v,v])],s.destination||locality||country||'')}</div></div><p class="footnote">Choose the applicable salary band or use the annual salary field to calculate it. Use full-time equivalent salary if part-time. Domestic rates are selected by each travel date’s financial year. Select meals within your travel times that the allowance covers and you paid for; leave provided or reimbursed meals off. Incidentals can apply to covered part days. Use separate comparisons when the applicable destination changes. Overseas meal amounts are daily totals.</p><label class="check"><input type="checkbox" name="allowance_received" ${s.allowance_received?'checked':''}> Genuine employer allowance received</label><label class="check"><input type="checkbox" name="allowance_declared" ${s.allowance_declared?'checked':''}> Allowance included in assessable income</label><details ${s.destination_class==='custom'?'open':''}><summary>Custom verified amounts (used only with Custom destination)</summary><div class="grid2">${meals.map(m=>field(m+' daily AUD','rate_'+m,'number',(custom[m]||0)/100,'min="0" step="0.01"')).join('')}</div>${field('Source, destination and financial year','source','text',s.source||'')}</details><p><a href="https://www.ato.gov.au/law/view/document?DocID=TXD/TD20264/NAT/ATO/00001" target="_blank" rel="noopener noreferrer">ATO TD 2026/4</a> · <a href="https://www.ato.gov.au/law/view/document?DocID=TXD/TD20254/NAT/ATO/00001" target="_blank" rel="noopener noreferrer">ATO TD 2025/4</a></p><div class="table-wrap"><table><thead><tr><th>Date</th>${meals.map(m=>`<th>${m}</th>`).join('')}</tr></thead><tbody>${days.map((d,i)=>`<tr><td>${esc(dateAU(d))}</td>${meals.map(m=>`<td><input aria-label="${esc(d+' '+m)}" type="checkbox" name="day_${i}_${m}" ${selected.get(d)?.[m]?'checked':''}></td>`).join('')}</tr>`).join('')}</tbody></table></div>${t.scope!=='personal'&&c.claim_cents>0?`<div class="notice"><strong>Actual costs for deduction review: ${money(c.claim_cents)}</strong><label class="check"><input type="checkbox" name="confirm_claim" ${c.claim_current?'checked':''}>Include these eligible costs in the tax forecast. I paid them, was not reimbursed and have the required evidence or a documented basis for the applicable exception.</label></div>`:''}
  ${editor()?'<div class="modal-footer"><button type="submit">Save trip review</button></div>':''}</form><details><summary>Recorded spending and selected reasonable amounts</summary><div class="table-wrap"><table><thead><tr><th>Date</th><th>Meal</th><th>Recorded unreimbursed allocation</th><th>Selected ATO amount</th></tr></thead><tbody>${c.rows.filter(r=>r.selected||r.actual_cents).map(r=>`<tr><td>${esc(dateAU(r.date))}</td><td>${esc(r.meal)}</td><td>${money(r.recorded_unreimbursed_cents)}</td><td>${r.reasonable_cents===null?'Unavailable':money(r.reasonable_cents)}</td></tr>`).join('')}</tbody></table></div></details>`);
  if(editor()){$('#modal').insertAdjacentHTML('afterbegin','<button type="button" class="secondary" id="log-actual-trip-cost">Log actual cost (no receipt)</button>');bind('#log-actual-trip-cost',()=>addActual(id).catch(e=>toast(e.message)));}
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
    remember_salary:Boolean(remember?.checked&&!remember.disabled&&(d.salary||Object.keys(salary_bands).length)),destination_class:d.destination_class,destination:d.overnight_destination,confirm_claim:f.elements.confirm_claim?.checked??false,source:d.source,allowance_received:f.elements.allowance_received.checked,allowance_declared:f.elements.allowance_declared.checked,custom_rates:Object.fromEntries(meals.map(m=>[m,d['rate_'+m]])),days:days.map((date,i)=>({date,...Object.fromEntries(meals.map(m=>[m,f.elements[`day_${i}_${m}`].checked]))}))};
   await api(`trips/${id}/overnight`,payload,'PUT');await view(id);toast('Comparison saved');
  });
 }
 return {isOvernight,view,addActual};
})();
