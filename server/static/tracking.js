'use strict';
const Tracking=(()=>{
 const km=m=>new Intl.NumberFormat('en-AU',{minimumFractionDigits:1,maximumFractionDigits:1}).format(m/1000);
 async function categoryForm(selected=null){
  modal('Expense categories',`<p class="muted">Rename categories across the web workspace. Existing expenses, budgets and rules keep their links. Older mobile apps may show the original names.</p><div class="category-list">${S.categories.map(c=>`<div class="category-entry"><span>${esc(categoryLabel(c))}</span>${owner()?`<button type="button" class="ghost rename-category" data-category="${esc(c)}" aria-label="Rename ${esc(categoryLabel(c))}">Rename</button>`:''}</div>`).join('')}</div>${bookkeeper()?`<form id="category-form">${field('New category name','category_name','text','','required maxlength="80"')}<button type="submit">Create category</button></form>`:''}`);
  document.querySelectorAll('.rename-category').forEach(b=>b.onclick=()=>{const key=b.dataset.category,previous=categoryLabel(key);modal('Rename expense category',`<form id="rename-category-form">${field('Category name','category_name','text',previous,'required maxlength="80"')}<p class="footnote">Existing expenses, item breakdowns, budgets and rules use this name automatically.</p><button type="submit">Save name</button></form>`);formHandler('#rename-category-form',async d=>{const r=await api('categories/rename',{category:key,name:d.category_name,previous},'PUT');S.category_labels=r.labels;render();await categoryForm(selected);toast('Category renamed.');});});
  if(bookkeeper())formHandler('#category-form',async d=>{S.categories=await api('categories',{name:d.category_name});toast('Category created.');if(selected){$('#modal').close();selected(d.category_name);}else categoryForm();});
 }
 async function preferences(){
  const p=await api('receipt-preferences');let selected=p.coverage?.place?.id||p.home_place_id||'',timer,sequence=0;
  modal('Receipt sorting preferences',`<form id="receipt-preferences"><p class="notice">Nearby suburbs are recognised automatically. Food receipts outside your local radius can be grouped into possible overnight trips for your review.</p>${field('Home base (city or suburb)','home_base','text',p.coverage?.place?.label||p.home_base,'placeholder="Search a suburb, city or postcode" maxlength="100" autocomplete="off" aria-controls="home-suggestions"')}<div id="home-suggestions" class="location-suggestions" aria-live="polite"></div>${field('Local radius (km)','local_radius_km','number',p.local_radius_km,'required min="1" max="200" step="1"')}<div id="home-coverage" class="home-coverage" aria-live="polite"></div><details><summary>Additional local names (optional)</summary>${field('Extra local names (comma separated)','home_aliases','text',p.home_aliases,'placeholder="Only needed for exceptions or alternate spellings" maxlength="1000"')}</details>${select('Default receipt workspace','scope',Features.scopes(p.scope,false),p.scope)}<p class="footnote">Distances use approximate suburb centres from a built-in Australian location list. Area suggestions use an approximate area centre. Pick your suburb for a more precise base. Unknown or ambiguous locations stay in the document inbox. Being away from home does not establish an overnight stay; confirm dates and purpose before accepting a trip.</p><button type="submit">Save receipt preferences</button></form>`);
  function showCoverage(c){const el=$('#home-coverage');if(!el)return;el.innerHTML=c.resolved?`<strong>${c.local_count} suburbs recognised as local</strong><p class="footnote">Base: ${esc(c.place.label)}</p><details><summary>Examples of nearby suburbs</summary><ul>${c.examples.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details>`:'<p class="notice">Choose a location suggestion to enable automatic nearby-suburb matching.</p>';}
  async function preview(){try{const c=await api('locations/coverage',{home_place_id:selected,home_base:$('#home_base').value,local_radius_km:$('#local_radius_km').value});showCoverage(c);}catch(e){toast(e.message);}}
  showCoverage(p.coverage);
  if(role()==='tax_agent'){document.querySelectorAll('#receipt-preferences input,#receipt-preferences select,#receipt-preferences button').forEach(x=>x.disabled=true);return;}
  $('#home_base').oninput=()=>{selected='';clearTimeout(timer);const n=++sequence;showCoverage({resolved:false});timer=setTimeout(async()=>{try{const results=await api('locations?q='+encodeURIComponent($('#home_base')?.value||''));if(n!==sequence||!$('#home-suggestions'))return;$('#home-suggestions').innerHTML=results.length?results.map((x,i)=>`<button type="button" class="secondary home-choice" data-index="${i}">${esc(x.label)}</button>`).join(''):'<p class="footnote">No matching location. Try a postcode or nearby suburb.</p>';document.querySelectorAll('.home-choice').forEach(b=>b.onclick=()=>{const x=results[Number(b.dataset.index)];selected=x.id;$('#home_base').value=x.label;$('#home-suggestions').innerHTML='';preview();});}catch(e){toast(e.message);}},200);};
  $('#local_radius_km').onchange=preview;
  formHandler('#receipt-preferences',async d=>{await api('receipt-preferences',{...d,home_place_id:selected},'PUT');$('#modal').close();if(page==='receipts')await Receipts.page();toast('Receipt preferences saved.');});
 }
 function settings(){
  $('#settings-receipts-cards').insertAdjacentHTML('beforeend',`<section class="card tracking-settings"><h3>Categories & receipt sorting</h3><p class="muted">Manage expense categories and your home base for overnight suggestions.</p><div class="settings-options"><button class="secondary" id="category-settings">Expense categories →</button>${role()!=='tax_agent'?'<button class="secondary" id="receipt-preferences-settings">Home base & receipt sorting →</button>':''}</div></section>`);
  bind('#category-settings',()=>categoryForm());bind('#receipt-preferences-settings',()=>preferences().catch(e=>toast(e.message)));
 }
 const vehicleTabs=[
  ['vehicles','Drives'],
  ['vehicles/details','Vehicle details & costs'],
  ['vehicles/reports','Reports'],
 ];
 let driveDate='';
 const filtersByView={
  vehicles:{search:'',vehicle:'',scope:'all',fy:'all'},
  'vehicles/details':{search:'',vehicle:'',scope:'all',fy:'all'},
 };
 function showDay(date){
  driveDate=date;
  return navigate('vehicles');
 }
 async function vehiclesPage(){
  const view=page;
  const tabs=vehicleTabs.map(([key,label])=>
   `<a href="${pageURL(key)}" ${key===view?'class="active" aria-current="page"':''}>${esc(label)}</a>`
  ).join('');
  const drives=view==='vehicles',details=view==='vehicles/details';
  const action=drives?'<button id="log-journey" disabled>+ Log journey</button>':
   details?'<button id="add-vehicle" disabled>+ Add vehicle</button>':'';
  $('#content').innerHTML=heading('Vehicles','',editor()?action:'')+
   `<nav class="page-tabs vehicle-tabs" aria-label="Vehicle views">${tabs}</nav><div id="vehicle-body" aria-busy="true">Loading…</div>`;
  const root=$('#vehicle-body');
  try{
   const vehicles=await api('vehicles');
   if(!root.isConnected)return;
   V=vehicles;
   root.removeAttribute('aria-busy');
   if(drives){
    root.innerHTML='<div id="draft-drives"></div><section class="panel workflow-panel" id="workflow-body">Loading…</section><details class="section-tools" id="journey-history"><summary>Journey history</summary><div id="journey-register"></div></details>';
    draftQueue(root.querySelector('#draft-drives'));
    const date=driveDate||today();
    bind('#log-journey',()=>editJourney(null,null,date));
    if($('#log-journey'))$('#log-journey').disabled=false;
    const history=root.querySelector('#journey-history');
    history.ontoggle=async()=>{
     const register=history.querySelector('#journey-register');
     if(!history.open||register.hasChildNodes())return;
     register.textContent='Loading…';
     try{
      const records=await api('vehicle-journeys');
      if(register.isConnected)renderRegister(register,records,view);
     }catch(e){if(register.isConnected){register.textContent='';history.open=false;toast(e.message);}}
    };
    await Workflows.journeys(root.querySelector('#workflow-body'),date);
   }else if(details){
    bind('#add-vehicle',()=>editVehicle());
    if($('#add-vehicle'))$('#add-vehicle').disabled=false;
    renderRegister(root,E.filter(e=>e.vehicle_id),view);
   }else{
    renderReports(root);
   }
  }catch(e){if(root.isConnected){root.removeAttribute('aria-busy');root.innerHTML=`<p class="error">${esc(e.message)}</p>`;}}
 }
 async function draftQueue(container){
  if(!owner()||!S.capabilities?.journey_drafts)return;
  try{
   const drafts=await api('journey-drafts');
   if(!container.isConnected||!drafts.length)return;
   container.innerHTML='<section class="panel"><div class="panel-header"><h2>Needs review ('+drafts.length+')</h2></div>'+
    '<p class="footnote">Backed up from your devices across all dates. Confirm a drive to include it in the logbook and reports.</p>'+
    '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Route</th><th>Vehicle</th><th>Distance</th><th></th></tr></thead><tbody>'+
    drafts.map((d,i)=>`<tr><td>${esc(dateAU(d.date))}</td><td><strong>${esc(d.origin||'Start')} → ${esc(d.destination||'Finish')}</strong>${d.check_route?'<br><small>Check route</small>':''}</td><td>${esc(V.find(v=>v.id===d.vehicle_id)?.name||'')}</td><td>${km(d.distance_m)} km</td><td><button class="secondary" data-draft="${i}">Review drive</button></td></tr>`).join('')+
    '</tbody></table></div></section>';
   container.querySelectorAll('[data-draft]').forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    try{
     const item=await api('journey-drafts/'+drafts[b.dataset.draft].client_ref);
     if(container.isConnected)reviewDraft(item);
    }catch(e){toast(e.message);}finally{b.disabled=false;}
   });
  }catch(e){if(container.isConnected)container.textContent='Drive backups unavailable. '+e.message;}
 }
 function routePreview(route){
  const lines=[...route.recorded,...route.planned.map(p=>p.points)];
  let left=180,right=-180,top=-90,bottom=90;
  for(const line of lines)for(const p of line){
   left=Math.min(left,p.longitude);right=Math.max(right,p.longitude);
   bottom=Math.min(bottom,p.latitude);top=Math.max(top,p.latitude);
  }
  if(left>right)return '<p class="footnote">No route recorded. Verify the distance.</p>';
  const aspect=Math.cos((top+bottom)*Math.PI/360);
  const scale=Math.min(300/Math.max((right-left)*aspect,1e-6),170/Math.max(top-bottom,1e-6));
  const point=p=>[(160+(p.longitude-(left+right)/2)*aspect*scale).toFixed(2),(95+((top+bottom)/2-p.latitude)*scale).toFixed(2)].join(',');
  return '<svg class="workflow-route" viewBox="0 0 320 190" role="img" aria-label="Drive route preview">'+
   lines.map((line,i)=>`<polyline fill="none" stroke="${i<route.recorded.length?'#6350e8':'#d97706'}" stroke-width="2.4" points="${line.map(point).join(' ')}"/>`).join('')+
   '</svg><p class="footnote">Purple shows GPS. Orange shows planned or estimated sections. Gaps remain separate.</p>';
 }
 function reviewDraft(item){
  const stamp=s=>new Date(s*1000).toLocaleTimeString('en-AU',{timeZone:item.date_timezone,hour:'2-digit',minute:'2-digit',hour12:false});
  const hours=item.started_at==null?'':' · '+stamp(item.started_at)+'–'+stamp(item.ended_at)+' · '+esc(item.date_timezone);
  modal('Review drive',`<form id="review-drive">
   <p><strong>${esc(dateAU(item.date))}</strong>${hours}</p>${routePreview(item.route)}
   <div class="grid2">${select('Vehicle','vehicle_id',V.filter(v=>v.user_id===S.user.id).map(v=>[v.id,v.name]),item.vehicle_id)}
   ${field('Distance (km)','distance','number',item.distance_m/1000,'required min="0.001" step="0.001"')}
   ${field('From','origin','text',item.origin,'maxlength="200"')}${field('To','destination','text',item.destination,'maxlength="200"')}
   ${select('Trip type','scope',Features.scopes(item.scope),item.scope)}
   ${field('Work / business use (%)','percent','number',item.percent,'min="0" max="100" required')}</div>
   ${field('Purpose','purpose','text',item.purpose,'maxlength="1000"')}
   ${item.check_route?'<label><input type="checkbox" name="checked" required> I checked the incomplete or estimated route and distance.</label>':''}
   <div class="modal-footer"><button type="button" class="danger" id="discard-backup">Discard draft</button>
   <button type="submit">Confirm drive</button></div></form>`);
  const form=$('#review-drive'),scope=form.elements.scope,percent=form.elements.percent;
  function setType(){
   const personal=scope.value==='personal';
   form.elements.purpose.required=!personal;
   percent.disabled=personal;
   if(personal)percent.value=0;
  }
  scope.onchange=()=>{if(scope.value!=='personal'&&percent.disabled)percent.value=100;setType();};
  setType();
  formHandler('#review-drive',async data=>{
   await api('vehicle-journeys',{...data,vehicle_id:Number(data.vehicle_id),client_ref:item.client_ref,
    draft_version:item.version,from_backup:true,route_checked:data.checked==='on'});
   $('#modal').close();await showDay(item.date);toast('Drive confirmed.');
  });
  bind('#discard-backup',async()=>{
   if(!confirm('Discard this drive and its backup on all synced devices?'))return;
   try{
    await api('journey-drafts/'+item.client_ref,{draft_version:item.version},'DELETE');
    $('#modal').close();await vehiclesPage();toast('Draft discarded.');
   }catch(e){toast(e.message);}
  });
 }

 function renderRegister(root,records,view){
  const details=view==='vehicles/details',filter=filtersByView[view];
  const years=new Set(fyOptions().filter(([y])=>y!=='all').map(([y])=>Number(y)));
  records.forEach(r=>years.add(Number(r.date.slice(0,4))-(Number(r.date.slice(5,7))<7?1:0)));
  if(!V.some(v=>String(v.id)===filter.vehicle))filter.vehicle='';
  root.innerHTML=`<div class="toolbar trip-filters">
   ${field(details?'Search vehicle expenses':'Search journeys','vehicle-search','search',filter.search)}
   ${select('Vehicle filter','vehicle-filter',[['','All vehicles'],...V.map(v=>[v.id,v.name])],filter.vehicle)}
   ${select('Vehicle workspace','vehicle-scope',[['all','All workspaces'],...(role()==='employee'?[['business','Business']]:[['work','Employment'],['business','Business'],['personal','Personal']])],filter.scope)}
   ${select('Vehicle financial year','vehicle-fy',[['all','All financial years'],...[...years].sort((a,b)=>b-a).map(y=>[y,`FY ${y}–${String(y+1).slice(-2)}`])],filter.fy)}
   </div><div id="vehicle-results"></div>`;
  const results=root.querySelector('#vehicle-results');
  function draw(){
   const bounds=filter.fy==='all'?null:fyBounds(filter.fy),query=filter.search.trim().toLowerCase();
   const vehicles=V.filter(v=>!filter.vehicle||String(v.id)===filter.vehicle);
   const matching=records.filter(r=>{
    if(filter.vehicle&&String(r.vehicle_id)!==filter.vehicle)return false;
    if(bounds&&(r.date<bounds[0]||r.date>bounds[1]))return false;
    if(filter.scope!=='all'&&!(details?Splits.matches(r,filter.scope):r.scope===filter.scope))return false;
    const searchable=details?[r.merchant,r.notes,r.category,V.find(v=>v.id===r.vehicle_id)?.name]:[r.origin,r.destination,r.purpose,r.vehicle,r.owner];
    return searchable.join(' ').toLowerCase().includes(query);
   });
   if(details)drawDetails(results,vehicles,matching);else drawHistory(results,matching);
  }
  for(const [id,key] of [['vehicle-search','search'],['vehicle-filter','vehicle'],['vehicle-scope','scope'],['vehicle-fy','fy']]){
   const input=root.querySelector('#'+id);
   input.addEventListener(key==='search'?'input':'change',()=>{filter[key]=input.value;draw();});
  }
  draw();
 }
 function drawHistory(root,trips){
  root.innerHTML=WorkspaceUI.metrics([
   ['Distance recorded',km(trips.reduce((n,j)=>n+j.distance_m,0))+' km','Matching journeys','car'],
   ['Work / business kilometres',km(trips.reduce((n,j)=>n+(j.scope==='personal'?0:j.distance_m*j.percent/100),0))+' km','Allocated distance','reports'],
  ])+`<section class="panel vehicle-table"><div class="panel-header"><h2>Journeys</h2><span>${trips.length} records</span></div>
   <div class="table-wrap"><table><thead><tr><th>Date / vehicle</th><th>Route &amp; purpose</th><th>Workspace</th><th>Distance</th><th>Use</th><th></th></tr></thead>
   <tbody>${trips.map(j=>`<tr><td>${esc(dateAU(j.date))}<br><small>${esc(j.vehicle)}</small></td><td>${esc(j.origin||'—')} → ${esc(j.destination||'—')}<br><small>${esc(j.purpose)}</small></td>
    <td>${scopeName(j.scope)}</td><td>${km(j.distance_m)} km</td><td>${j.percent}%</td><td>${editor()?`<button class="ghost edit-journey" data-id="${j.id}">Edit journey</button>`:''}</td></tr>`).join('')}</tbody></table>
    ${trips.length?'':'<p class="empty">No matching journeys.</p>'}</div></section>`;
  root.querySelectorAll('.edit-journey').forEach(b=>b.onclick=()=>editJourney(trips.find(j=>j.id===Number(b.dataset.id))));
 }
 function drawDetails(root,vehicles,costs){
  root.innerHTML=`<div class="grid3">${vehicles.map(v=>`<section class="card">
   <div class="section-title"><h2>${esc(v.name)}</h2>${editor()?actionMenu('Vehicle actions for '+v.name,`<button class="edit-vehicle" data-id="${v.id}">Edit vehicle</button>`):''}</div>
   <p>${esc(v.registration||'Registration not set')} · ${esc(v.owner)}</p>${v.notes?`<p>${esc(v.notes)}</p>`:''}
   <p><strong>${v.odometer_estimate_m==null?'No odometer baseline':km(v.odometer_estimate_m)+' km'}</strong>${v.odometer_estimate_m==null?'':' · estimated odometer'}</p>
   ${v.odometer_ambiguous_trips?`<p class="footnote">${v.odometer_ambiguous_trips} trip(s) need timing review for the odometer.</p>`:''}
   <button class="secondary vehicle-odometer" data-id="${v.id}">Odometer log</button>
   <button class="secondary vehicle-running-costs" data-id="${v.id}">Running costs</button>
   ${editor()?`<button class="secondary vehicle-add-expense" data-id="${v.id}">+ Vehicle expense</button>`:''}</section>`).join('')}</div>
   ${!V.length?'<section class="panel empty"><h2>Add your first vehicle</h2></section>':''}
   <section class="panel vehicle-table"><div class="panel-header"><h2>Vehicle expenses</h2><span>${costs.length} records · ${money(costs.reduce((sum,e)=>sum+e.amount_cents,0))}</span></div>${table(costs)}</section>`;
  root.querySelectorAll('.vehicle-running-costs').forEach(b=>b.onclick=()=>showRunningCosts(Number(b.dataset.id)).catch(e=>toast(e.message)));
  root.querySelectorAll('.vehicle-odometer').forEach(b=>b.onclick=()=>odometerLog(Number(b.dataset.id)));
  root.querySelectorAll('.edit-vehicle').forEach(b=>b.onclick=()=>editVehicle(V.find(v=>v.id===Number(b.dataset.id))));
  root.querySelectorAll('.vehicle-add-expense').forEach(b=>b.onclick=()=>{
   const vehicle=V.find(v=>v.id===Number(b.dataset.id));
   expenseModal(null,null,{vehicle_id:vehicle.id,category:'Vehicle expenses',scope:vehicle.owner_role==='employee'?'business':'work',percent:100,amount_cents:0});
  });
  tableEvents();
 }
 function renderReports(root){
  root.innerHTML=`<div class="grid2">
   <section class="card"><h2>Mileage reports</h2><p>Download a mileage PDF for one vehicle and period, or export all visible journeys as a CSV.</p>
    <button class="secondary" id="vehicle-report" ${V.length?'':'disabled'}>Download mileage PDF</button>
    <a class="button-link secondary" href="/api/vehicle-journeys?format=csv">Export journeys CSV</a></section>
   <section class="card"><h2>Vehicle method comparison</h2><p>Compare logbook and cents-per-kilometre estimates for a vehicle and financial year.</p>
    ${V.length?select('Vehicle to compare','compare-vehicle',V.map(v=>[v.id,v.name]),V[0].id)+'<button class="secondary" id="vehicle-compare">Compare vehicle methods</button>':'<a href="#/vehicles/details">Add a vehicle in Vehicle details &amp; costs</a>'}</section></div>`;
  bind('#vehicle-report',mileageReport);
  bind('#vehicle-compare',()=>Planning.compare(Number($('#compare-vehicle').value)));
 }
 function mileageReport(){
  const currentYear=Number(today().slice(0,4))-(Number(today().slice(5,7))<7?1:0),range=fyBounds(currentYear);
  modal('Mileage report',`<form id="mileage-report-form">${select('Vehicle','report_vehicle',V.map(v=>[v.id,`${v.name}${v.registration?' · '+v.registration:''}`]),V[0]?.id)}<div class="grid2">${field('From date','from','date',range[0],'required')}${field('To date','to','date',range[1],'required')}</div>${select('Journeys to include','scope',[['all','All workspaces'],['work','Employment'],['business','Business'],['personal','Personal']],'all')}${field('Reimbursement rate (AUD per km, optional)','rate','number','','min="0" max="1000" step="0.0001" placeholder="Leave blank for distances only"')}<p class="footnote">Choose the report period above. An optional rate estimates reimbursement for allocated employment/business kilometres; it does not set an ATO tax rate or change your tax forecast.</p><div class="modal-footer"><button type="submit">Download PDF</button></div></form>`);
  formHandler('#mileage-report-form',async p=>{
   if(p.from>p.to)throw Error('To date must be on or after From date.');
   const query=new URLSearchParams({from:p.from,to:p.to,scope:p.scope,rate:p.rate});
   const response=await fetch(`/api/vehicles/${p.report_vehicle}/report.pdf?${query}`);
   if(!response.ok){const error=await response.json();throw Error(error.error||'Unable to generate report.');}
   const link=document.createElement('a'),url=URL.createObjectURL(await response.blob());link.href=url;link.download=`expense-pilot-mileage-${p.from}-${p.to}.pdf`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);$('#modal').close();toast('Mileage report downloaded.');
  });
 }
 function fuelFields(expense,{markFromReceipt=false}={}){
  const saved=expense.fuel_details||{};
  const savedLitres=expense.fuel_volume_ml==null?saved.litres:expense.fuel_volume_ml/1000;
  const reading=expense.fuel_odometer_m==null?saved.odometer_km:expense.fuel_odometer_m/1000;
  const source=expense.fuel_odometer_source??saved.odometer_source??'unknown';
  const tank=expense.fuel_full_tank??saved.full_tank;
  const active=expense.fuel_details!==null&&(expense.fuel_volume_ml!=null||expense.new_fuel||expense.fuel_details||
   (markFromReceipt&&expense.fuel_receipt_litres!=null));
  return `<fieldset id="fuel-details" class="allocation-fields span2" data-preserve-reading="${expense.fuel_volume_ml!=null||!!expense.fuel_details}">
   <legend>Fuel details</legend>
   <label class="check"><input type="checkbox" name="is_fuel" ${active?'checked':''}> Record as a fuel fill-up</label>
   <div class="grid2" id="fuel-measurements">
    ${field('Litres','fuel_litres','number',savedLitres??expense.fuel_receipt_litres??'','min="0.001" max="1000" step="0.001" required')}
    ${field('Fill-up time (optional)','fuel_time','time',expense.fuel_time??expense.fuel_receipt_time??'','aria-describedby="fuel-time-zone"')}
    ${field('Odometer (km)','fuel_km','number',reading??'','min="0" max="10000000" step="0.001" aria-describedby="fuel-estimate"')}
    ${select('Odometer source','fuel_source',[['unknown','Unknown / not confirmed'],['estimated','Estimated from synced drives'],['dashboard','Confirmed dashboard reading']],source)}
    ${select('Tank after fill-up','fuel_tank',[['','Select full or partial'],['full','Full'],['partial','Partial']],tank==null?'':tank?'full':'partial')}
    <p id="fuel-time-zone" class="footnote span2">Use ${esc(WorkspaceTime.zone())} time for the odometer estimate.</p>
    <p id="fuel-estimate" class="footnote span2" role="status"></p>
    <p class="footnote span2">Check the litres against the receipt and use the fuel-only amount for the price per litre.</p>
   </div>
  </fieldset>`;
 }
 function bindFuelFields(form,{prefix='',allowed=true}={}){
  const {is_fuel:fillUp,fuel_litres:litres,fuel_time:clock,fuel_km:reading,fuel_tank:tank,fuel_source:source}=form.elements;
  const vehicle=form.elements[prefix+'vehicle_id'], date=form.elements[prefix+'date'], category=form.elements[prefix+'category'];
  const details=form.querySelector('#fuel-details'), measurements=form.querySelector('#fuel-measurements');
  const hint=form.querySelector('#fuel-estimate');
  const available=()=>allowed&&!!vehicle.value&&category.value!=='Meals';
  const active=()=>available()&&fillUp.checked;
  tank.required=true;
  let revision=0, estimated=false, fuelChoiceChanged=false, preserveInitial=details.dataset.preserveReading==='true';
  const sourceHint=()=>{reading.required=source.value!=='unknown';hint.textContent=source.value==='estimated'?'Estimated from synced drives. This is not a confirmed dashboard reading.':source.value==='dashboard'?'Confirmed dashboard reading.':'Reading source is unknown. Confirm against the dashboard when available; estimates are never promoted automatically.';};
  const clearEstimate=()=>{
   revision++;
   if(estimated){reading.value='';source.value='unknown';}
   estimated=false;
   sourceHint();
  };
  const suggest=async()=>{
   clearEstimate();
   if(!active()||reading.value)return;
   let day;
   try{day=dateValue(date);}catch(_){return;}
   if(!day)return;
   const version=revision, params=new URLSearchParams({date:day,time:clock.value});
   const isCurrent=()=>form.isConnected&&form.closest('dialog')?.open&&version===revision;
   try{
    const result=await api(`vehicles/${vehicle.value}/odometer/estimate?${params}`);
    if(!isCurrent())return;
    if(result.estimate_m!=null){
     reading.value=result.estimate_m/1000;
     estimated=true;
     source.value='estimated';sourceHint();
    }else{
     hint.textContent={
      time_needed:'Enter the fill-up time to estimate the odometer for this date.',
      no_baseline:'Enter the dashboard odometer or add an earlier actual reading in the Odometer log.',
      trip_timing:'A tracked drive overlaps this time or has no time recorded. Enter the dashboard odometer.',
      clock_ambiguous:'This time occurs twice when the clocks change. Enter the dashboard odometer.',
      future:'Use the date and time the fill-up took place.',
     }[result.reason]||'Enter the dashboard odometer.';
    }
   }catch(error){if(isCurrent())hint.textContent=error.message;}
  };
  const update=()=>{
   details.hidden=!available();
   fillUp.disabled=!available();
   measurements.hidden=!active();
   for(const element of measurements.querySelectorAll('input, select'))element.disabled=!active();
   if(preserveInitial){preserveInitial=false;sourceHint();}else suggest();
  };
  vehicle.addEventListener('change',()=>{reading.value='';source.value='unknown';fuelChoiceChanged ||= fillUp.checked;update();});
  fillUp.addEventListener('change',()=>{fuelChoiceChanged=true;update();});
  category.addEventListener('change',update);
  date.addEventListener('input',()=>{if(source.value==='estimated')estimated=true;clearEstimate();});
  date.addEventListener('change',suggest);
  clock.addEventListener('input',()=>{if(source.value==='estimated')estimated=true;suggest();});
  reading.addEventListener('input',()=>{
   revision++;
   estimated=false;
   source.value='unknown';sourceHint();
  });
  source.addEventListener('change',()=>{revision++;estimated=false;sourceHint();});
  update();
  return {
   applyReceipt(receipt){
    if(receipt.fuel_litres!=null){
     if(!litres.value)litres.value=receipt.fuel_litres;
     if(!clock.value&&receipt.fuel_time)clock.value=receipt.fuel_time;
     fillUp.checked=true;
    }
    update();
   },
   values(draft=false){
    if(!active())return draft&&fuelChoiceChanged?{fuel_details:null,fuel_time:null}:{};
    return {
     fuel_details:{litres:litres.value,odometer_km:reading.value,odometer_source:source.value,full_tank:tank.value?tank.value==='full':null},
     fuel_time:clock.value||null,
    };
   },
  };
 }
 function saveFuelFields(data,fields,expense){
  const {fuel_details}=fields.values();
  if(fuel_details||expense.fuel_volume_ml!=null)data.fuel_details=fuel_details??null;
  for(const key of ['is_fuel','fuel_litres','fuel_time','fuel_km','fuel_tank','fuel_source'])delete data[key];
 }
 async function showRunningCosts(vid,range={},showExpenses=false){
  const vehicle=V.find(item=>item.id===vid);
  const path=`vehicles/${vid}/running-costs`;
  const result=await api(path+'?'+new URLSearchParams(range));
  if(page!=='vehicles/details'||!vehicle)return;
  const period={from:result.start,to:result.end};
  const reopen=()=>showRunningCosts(vid,period,showExpenses);
  const units=new Intl.NumberFormat('en-AU',{minimumFractionDigits:2,maximumFractionDigits:3});
  const typeName=kind=>({running:'Other running costs',parking_tolls:'Parking and tolls',purchase:'Vehicle purchase'}[kind]||kind.replace('_',' ').replace(/^./,s=>s.toUpperCase()));
  const costRows=Object.entries(result.breakdown).sort((a,b)=>b[1]-a[1]).map(([kind,amount])=>({name:typeName(kind),amount}));
  const rateHint=result.measured
   ? `${km(result.distance_m)} km measured · ${dateAU(result.measured.from)} to ${dateAU(result.measured.to)}`
   : 'Add two odometer readings in this period.';
  const fuelRows=result.fuel.map(item=>`<tr>
   <td><button class="ghost running-expense" data-id="${item.id}">${esc(item.merchant)}</button><br><small>${esc(dateAU(item.date))}</small></td>
   <td>${item.odometer_m==null?'—':km(item.odometer_m)+' km'}<br><small>${esc({dashboard:'Confirmed dashboard',estimated:'Estimated',unknown:'Unknown / not confirmed'}[item.odometer_source]||'Unknown / not confirmed')}</small></td>
   <td>${item.volume_ml==null?'—':units.format(item.volume_ml/1000)}</td>
   <td>${item.price_per_litre==null?'—':'$'+item.price_per_litre.toFixed(3)}</td>
   <td>${money(item.amount_cents)}${item.reimbursed?'<br><small>Reimbursed</small>':''}</td>
   <td>${item.full_tank==null?'—':item.full_tank?'Full':'Partial'}</td>
  </tr>`).join('');
  modal('Vehicle running costs · '+vehicle.name,`
   <form id="running-cost-range" class="toolbar">
    ${field('From date','from','date',result.start,'required')}
    ${field('To date','to','date',result.end,'required')}
    <button class="secondary" type="submit">Apply dates</button>
    <a class="button-link secondary" href="/api/${path}.csv?${new URLSearchParams(period)}">Download CSV</a>
    ${editor()?'<button type="button" id="add-fuel">+ Add fuel</button>':''}
   </form>
   ${WorkspaceUI.metrics([
    ['Running costs',money(result.running_cents),'Unreimbursed operating expenses','card'],
    ['Fuel spend',money(result.fuel_cents),result.fuel.filter(row=>row.volume_ml!=null).length+' logged fill-ups','money'],
    ['Cost per kilometre',result.cents_per_km==null?'—':money(result.cents_per_km),rateHint,'car'],
    ['Fuel economy',result.litres_per_100_km==null?'—':result.litres_per_100_km.toFixed(1)+' L/100 km',
     result.economy_distance_m?km(result.economy_distance_m)+' km between full tanks':'Log at least two full tanks.','car'],
   ])}
   <div class="grid2">
    <section class="card"><h3>Fuel log</h3>
     ${fuelRows?`<div class="table-wrap"><table><thead><tr><th>Merchant / date</th><th>Odometer</th><th>Litres</th><th>AUD/L</th><th>Amount</th><th>Tank</th></tr></thead><tbody>${fuelRows}</tbody></table></div>`:'<p class="muted">No fuel expenses in this period.</p>'}
     <p class="footnote">Open an expense to see its receipt or add fill-up details.</p>
    </section>
    <section class="card"><h3>Cost breakdown</h3>${Workspace.breakdown(costRows,'No running costs in this period.')}
     <button class="ghost" id="report-vehicle-expenses">${showExpenses?'Hide':'View'} vehicle expenses</button>
     <p class="footnote">Purchase costs, parking, tolls and reimbursements are excluded. Cost per kilometre uses expenses in the measured odometer dates.</p>
    </section>
   </div>
   ${showExpenses?`<section class="card"><h3>Vehicle expenses</h3>${table(result.costs.map(row=>E.find(e=>e.id===row.id)).filter(Boolean))}</section>`:''}
  `);
  formHandler('#running-cost-range',values=>showRunningCosts(vid,values,showExpenses));
  bind('#report-vehicle-expenses',()=>showRunningCosts(vid,period,!showExpenses).catch(e=>toast(e.message)));
  bind('#add-fuel',()=>expenseModal(null,null,{
   vehicle_id:vid,new_fuel:true,category:'Vehicle expenses',scope:vehicle.owner_role==='employee'?'business':'personal',
   percent:vehicle.owner_role==='employee'?100:0,amount_cents:null,
  },reopen));
  if(showExpenses)tableEvents();
  document.querySelectorAll('.running-expense').forEach(button=>{
   button.onclick=()=>{
    const expense=E.find(item=>item.id===Number(button.dataset.id));
    if(expense)expenseModal(expense,null,null,reopen);
   };
  });
 }
 async function odometerLog(vid){
  try{
   const data=await api('vehicles/'+vid+'/odometer'),v=V.find(v=>v.id===vid);
   modal('Odometer · '+(v?.name||'Vehicle'),`<section class="card"><div class="label">Estimated odometer</div><div class="metric">${data.estimate_m==null?'Add an actual reading':km(data.estimate_m)+' <small>km</small>'}</div><p class="footnote">Adds the full distance of personal and work/business journeys uploaded to this server. Trips still only on your phone are not included here.</p>${data.ambiguous_trips?`<p class="footnote">${data.ambiguous_trips} trip(s) overlap a reading or have no time on that day. They are excluded from the estimate; check their times or add a reading after those trips.</p>`:''}</section><div class="section-title"><h3>Actual dashboard readings</h3>${editor()?'<button id="add-odometer">+ Add reading</button>':''}</div><div class="table-wrap"><table><thead><tr><th>Reading taken</th><th>Actual km</th><th>Difference from estimate</th><th></th></tr></thead><tbody>${[...data.readings].reverse().map(r=>`<tr><td>${esc(WorkspaceTime.stamp(r.recorded_at*1000))}<br><small>${esc(r.notes)}</small></td><td>${km(r.reading_m)}</td><td>${r.difference_m==null?'—':(r.difference_m>=0?'+':'')+km(r.difference_m)+' km'}</td><td>${editor()?`<button class="ghost edit-odometer" data-id="${r.id}">Edit</button>`:''}</td></tr>`).join('')}</tbody></table></div><p class="footnote">The estimate can differ from the car because of unrecorded driving or GPS accuracy. Add an actual reading to reconcile it. Earlier readings remain in this log.</p>`);
   bind('#add-odometer',()=>editOdometer(vid));document.querySelectorAll('.edit-odometer').forEach(b=>b.onclick=()=>editOdometer(vid,data.readings.find(r=>r.id===Number(b.dataset.id))));
  }catch(e){toast(e.message);}
 }
 function editOdometer(vid,r=null){
  const when=WorkspaceTime.local(r?r.recorded_at*1000:Date.now());
  modal(r?'Edit odometer reading':'Add odometer reading',`<form id="odometer-form">${field('Dashboard odometer (km)','reading','number',r? r.reading_m/1000:'','required min="0" max="10000000" step="0.001"')}${WorkspaceTime.dateTimeFields('reading','Reading taken',when)}${select('If this clock time occurs twice','occurrence',[['','Ask me if needed'],['first','First occurrence'],['second','Second occurrence']],'')}${field('Notes','notes','text',r?.notes||'','maxlength="1000"')}<p class="footnote">Enter an actual dashboard reading after stopping the trip. This becomes the baseline for subsequent trips.</p><div class="modal-footer"><button type="button" class="secondary" id="back-odometer">Back to log</button>${r?'<button type="button" class="danger" id="delete-odometer">Delete reading</button>':''}<button type="submit">Save reading</button></div></form>`);
  bind('#back-odometer',()=>odometerLog(vid));
  formHandler('#odometer-form',async d=>{await api('vehicles/'+vid+'/odometer'+(r?'/'+r.id:''),{reading:d.reading,recorded_local:d.reading_date+'T'+d.reading_time,occurrence:d.occurrence,notes:d.notes,...(r?{version:r.version}:{})},r?'PUT':'POST');await vehiclesPage();await odometerLog(vid);toast('Odometer reading saved.');});
  bind('#delete-odometer',async()=>{if(!confirm('Delete this actual reading and recalculate the estimate?'))return;try{await api('vehicles/'+vid+'/odometer/'+r.id,{version:r.version},'DELETE');await vehiclesPage();await odometerLog(vid);}catch(e){toast(e.message);}});
 }
 function editVehicle(v=null,onSaved=null){
  modal(v?'Edit vehicle':'Add vehicle',`<form id="vehicle-form">${field('Vehicle name','name','text',v?.name||'','required maxlength="100" placeholder="e.g. Kia Cerato"')}${field('Registration','registration','text',v?.registration||'','maxlength="30"')}${field('Vehicle notes','notes','text',v?.notes||'','maxlength="1000"')}<div class="modal-footer">${v?'<button class="danger" type="button" id="delete-vehicle">Delete vehicle</button>':''}<button type="submit">Save vehicle</button></div></form>`);
  formHandler('#vehicle-form',async d=>{const saved=await api('vehicles'+(v?'/'+v.id:''),d,v?'PUT':'POST');$('#modal').close();await refresh();await vehiclesPage();if(onSaved)onSaved(saved.id);toast('Vehicle saved.');});bind('#delete-vehicle',async()=>{if(!confirm('Delete this vehicle? Vehicles with linked records cannot be deleted.'))return;try{await api('vehicles/'+v.id,{},'DELETE');$('#modal').close();await refresh();await vehiclesPage();}catch(e){toast(e.message);}});
 }
 function editJourney(j=null,vid=null,date=driveDate||today()){
  if(!V.length)return editVehicle(null,id=>editJourney(null,id,date));const x=j||{vehicle_id:vid||V[0].id,date,scope:Features.defaultScope(),percent:100};
  const vehicleOwner=V.find(v=>v.id===x.vehicle_id)?.user_id;
  modal(j?'Edit journey':'Log vehicle journey',`<form id="journey-form"><div class="grid2">${select('Vehicle','vehicle_id',V.filter(v=>!j||v.user_id===vehicleOwner).map(v=>[v.id,v.name]),x.vehicle_id)}${field('Journey date','date','date',x.date,'required')}${field('From location','origin','text',x.origin||'')}${field('To location','destination','text',x.destination||'')}${select('Journey workspace','scope',Features.scopes(x.scope),x.scope)}${field('Work / business use (%)','percent','number',x.percent,'min="0" max="100" required')}</div>${field('Journey purpose','purpose','text',x.purpose||'','maxlength="1000"')}<p class="footnote">Enter both odometer readings, or just the distance. Odometer readings take precedence.</p><div class="grid3">${field('Odometer start (km)','odometer_start','number',x.odometer_start==null?'':x.odometer_start/1000,'min="0" step="0.001"')}${field('Odometer end (km)','odometer_end','number',x.odometer_end==null?'':x.odometer_end/1000,'min="0" step="0.001"')}${field('Distance (km)','distance','number',x.distance_m?x.distance_m/1000:'','min="0.001" step="0.001"')}</div><div class="modal-footer">${j?'<button type="button" class="danger" id="delete-journey">Delete journey</button>':''}<button type="submit">Save journey</button></div></form>`);
  const purposeRule=()=>{const personal=$('#scope').value==='personal';$('#purpose').required=!personal;$('#purpose').previousElementSibling.textContent=personal?'Journey purpose (optional)':'Journey purpose';};$('#scope').addEventListener('change',purposeRule);purposeRule();
  formHandler('#journey-form',async d=>{await api('vehicle-journeys'+(j?'/'+j.id:''),d,j?'PUT':'POST');$('#modal').close();await showDay(d.date);toast('Journey saved.');});bind('#delete-journey',async()=>{if(!confirm('Delete this journey?'))return;try{await api('vehicle-journeys/'+j.id,{},'DELETE');$('#modal').close();await vehiclesPage();}catch(e){toast(e.message);}});
 }
 return {categories:categoryForm,preferences,settings,vehicles:vehiclesPage,showDay,editJourney,fuelFields,bindFuelFields,saveFuelFields};
})();
