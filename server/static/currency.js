/* One reviewed conversion contract for expenses, receipts and overnight costs. */
const Currency=(()=>{
 function mount(form,{amount,date,existing=null,seed={}}){
  let saved=null;try{saved=JSON.parse(existing?.fx_json||'null');}catch{}
  let preview=null,referenceId=null;
  const host=document.createElement('section');host.className='currency-review';
  host.innerHTML=`<label class="check"><input type="checkbox" id="fx-enabled">Convert an original currency amount</label><p class="footnote">AUD remains the default. Reference conversion and the bank’s actual AUD charge are separate. Rates are freely available from the RBA or ECB via Frankfurter; neither endorses this app.</p>${saved?`<p id="fx-saved">Saved conversion: ${esc(saved.original_amount)} ${esc(saved.currency)} → ${money(saved.aud_cents)} · ${esc(saved.attribution)} · observation ${esc(saved.observation_date||'manual')} · ${esc(saved.state)}. Frozen until you explicitly correct it.</p><button type="button" class="secondary" id="fx-history">Conversion history</button><pre id="fx-history-output" hidden></pre>`:''}<div id="fx-fields" hidden><div class="grid2">${field('Original currency','fx-currency','text',saved?.currency||seed.currency||'AUD','maxlength="3"')}${field('Original amount','fx-original','number',saved?.original_amount||seed.original_amount||'','step="any"')}${field('Applicable conversion date','fx-date','date',saved?.effective_date||dateValue(date)||today())}${select('Conversion method','fx-method',[['reference','Official daily reference'],['manual','Documented manual rate'],['bank','Actual bank AUD override']])}${field('Manual rate: AUD for 1 foreign unit','fx-rate','number','','step="any" min="0"')}${field('Actual bank AUD (optional, separately retained)','fx-bank','number',saved?.bank_aud_cents!=null?(saved.bank_aud_cents/100).toFixed(2):'','step="0.01"')}</div>${field('Why this conversion date applies','fx-basis','text',saved?.date_basis||'','maxlength="500"')}${field('Manual rate / bank statement source','fx-source','text','','maxlength="500"')}<p class="footnote">The applicable tax date is not always the payment date. Ordinary deductions generally use the earlier of when incurred and paid; other rules differ. Choose and review the date. Future dates are estimates only. Previous observations show their actual date; today may be provisional. No automatic tax treatment.</p>${existing?field('Reason for correcting the saved amount / conversion','fx-reason','text','','maxlength="500"'):''}<button type="button" class="secondary" id="fx-preview">Preview conversion</button><p id="fx-result" role="status"></p><label class="check"><input type="checkbox" id="fx-confirm">I reviewed the original amount, date, source and AUD result</label></div>`;
  form.querySelector('.modal-footer')?.before(host);
  if(!host.isConnected)form.append(host);
  host.querySelectorAll('[name]').forEach(e=>e.removeAttribute('name'));
  const q=id=>host.querySelector('#fx-'+id), value=id=>q(id).value;
  const invalidate=()=>{preview=null;q('confirm').checked=false;q('result').textContent='Details changed. Preview and review again.';};
  q('enabled').onchange=()=>{q('fields').hidden=!q('enabled').checked;};
  host.querySelectorAll('input,select').forEach(e=>{if(!['fx-enabled','fx-confirm','fx-reason'].includes(e.id))e.addEventListener('input',invalidate);});
  date.addEventListener('input',invalidate);
  q('history')?.addEventListener('click',async()=>{try{const h=await api(`expenses/${existing.id}/currency-history`);q('history-output').hidden=false;q('history-output').textContent=JSON.stringify(h,null,2);}catch(e){toast(e.message);}});
  q('preview').onclick=async()=>{
   const button=q('preview');button.disabled=true;preview=null;q('confirm').checked=false;
   try{
    const data={currency:value('currency'),original_amount:value('original'),effective_date:dateValue(q('date')),date_basis:value('basis'),method:value('method'),manual_rate:value('rate'),bank_aud:value('bank'),source_note:value('source')};
    if(referenceId&&data.method!=='reference')data.reference_quote_id=referenceId;
    const signature=JSON.stringify(data),r=await api('currency/quote',data);
    // A response must never silently replace a newer user edit.
    const now={currency:value('currency'),original_amount:value('original'),effective_date:dateValue(q('date')),date_basis:value('basis'),method:value('method'),manual_rate:value('rate'),bank_aud:value('bank'),source_note:value('source')};
    if(data.reference_quote_id)now.reference_quote_id=data.reference_quote_id;
    if(JSON.stringify(now)!==signature)throw Error('Details changed during lookup. Preview again.');
    preview=r;if(r.method==='reference')referenceId=r.id;
    amount.value=(r.aud_cents/100).toFixed(2);amount.dispatchEvent(new Event('input',{bubbles:true}));
    q('result').textContent=`${r.original_amount} ${r.currency} × ${r.rate} AUD per unit = ${(r.aud_cents/100).toFixed(2)} AUD. ${r.attribution}; ${r.dataset}; effective ${r.effective_date}; observation ${r.observation_date||'manual'}; ${r.state}${r.cache_outage?'; provider unavailable — cached observation':''}. Bank AUD: ${r.bank_aud_cents==null?'not supplied':(r.bank_aud_cents/100).toFixed(2)}. ${r.reference_conversion?'Earlier official reference retained separately.':''}`;
   }catch(e){q('result').textContent=e.message;}finally{button.disabled=false;}
  };
  if(seed.fx_draft){
   const draft=seed.fx_draft;
   for(const id of ['currency','original','date','method','rate','bank','basis','source'])if(typeof draft[id]==='string')q(id).value=id==='date'?dateAU(draft[id]):draft[id];
   q('enabled').checked=draft.enabled===true;q('fields').hidden=!q('enabled').checked;
   preview=draft.preview||null;referenceId=draft.referenceId||null;q('confirm').checked=draft.confirmed===true;
   q('result').textContent=preview?`Saved preview: ${preview.original_amount} ${preview.currency} → ${preview.aud_cents/100} AUD · ${preview.attribution}. Check before filing.`:'';
  }
  return {draft(){return {fx_draft:{...Object.fromEntries(['currency','original','date','method','rate','bank','basis','source'].map(id=>[id,id==='date'?dateValue(q(id)):value(id)])),enabled:q('enabled').checked,confirmed:q('confirm').checked,preview,referenceId}};},payload(){
   if(!q('enabled').checked)return {};
   if(!preview||!q('confirm').checked)throw Error('Preview and confirm the currency conversion first.');
   if(preview.state==='estimate')throw Error('Future conversion is a budget estimate only; do not save as a completed expense.');
   return {fx_quote_id:preview.id,fx_confirmed:true,fx_correction_reason:q('reason')?.value||''};
  }};
 }
 return {mount};
})();
