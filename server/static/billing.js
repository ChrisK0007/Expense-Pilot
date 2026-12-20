'use strict';
const Billing = (() => {
  const billingModal=(title,html)=>{modal(title,html);$('#modal').classList.add('billing-dialog');};
  let docs = [], clients = [], services = [], config = {}, kind = 'invoice', status = 'all', search = '', clientFilter = '', dateFilter = 'all', sortKey = 'issue_date', sortDirection = -1;
  const requestKey = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
  const label = s => ({part_paid:'Part paid',issued:'Issued',unpaid:'Unpaid',overdue:'Overdue',paid:'Paid',draft:'Draft',accepted:'Accepted',declined:'Declined',converted:'Converted',void:'Void'}[s] || s);
  const area = (name, title, value='', max=5000) => `<div class="field"><label for="${name}">${title}</label><textarea id="${name}" name="${name}" maxlength="${max}">${esc(value)}</textarea></div>`;
  const check = (name, title, value=false) => `<label class="check"><input type="checkbox" name="${name}" ${value?'checked':''}>${title}</label>`;
  const link = (title, href) => `<a class="button-link secondary" href="${href}">${title}</a>`;
  const badge = d => `<span class="pill billing-${esc(d.status)}">${label(d.status)}</span>`;
  const click = (selector, handler) => document.querySelectorAll(selector).forEach(el => {if(!bookkeeper()&&!['.view-doc','#clear-client','.client-invoices','.client-statement','.time-document','.edit-client'].includes(selector)){el.disabled=true;return;}el.onclick = async () => {
    el.disabled = true;
    try { await handler(el); } catch (error) { toast(error.message); } finally { el.disabled = false; }
  };});
  const go = key => navigate(key);
  const paymentDetailsNotice = d => d.payment_details_differ_from_default
    ? '<p class="notice payment-details-review">Payment instructions differ from your current default. Check them before issuing.</p>'
    : '';
  function navigation(active){
    const pages=[['invoices','Invoices'],['quotes','Quotes'],['clients','Clients'],['recurring','Recurring invoices'],['services','Services & prices'],['time','Billable time']];
    return `<nav class="billing-tabs" aria-label="Billing pages">${pages.map(([key,title])=>`<button type="button" data-billing-page="${key}" class="${key===active?'active':''}" ${key===active?'aria-current="page"':''}>${title}</button>`).join('')}${owner()?`<button type="button" id="branding-tab" ${active==='branding'?'class="active" aria-current="page"':''}>Branding</button><button type="button" id="email-settings-tab">Email settings</button>`:''}</nav>`;
  }
  function bindNavigation(){
    document.querySelectorAll('[data-billing-page]').forEach(button=>button.onclick=()=>{const next=button.dataset.billingPage;if(['invoices','quotes'].includes(next)){status='all';clientFilter='';dateFilter='all';search='';}go(next);});
    click('#branding-tab',()=>BillingWorkspace.design());click('#email-settings-tab',emailSettings);
  }
  function emailSettings(){
    billingModal('Email settings',`<p class="muted">Choose how your invoices, quotes and reminders are emailed.</p><div class="email-settings-links"><button class="secondary" id="email-hub-templates">Email templates & signature →</button><button class="secondary" id="email-hub-reminders">Automatic invoice reminders →</button><button class="secondary" id="email-hub-delivery">Email delivery (SMTP) →</button><button class="secondary" id="email-hub-defaults">Invoice & quote defaults →</button></div><p class="footnote">Invoice and quote defaults control the notes and payment instructions on the document itself.</p>`);
    $('#modal').classList.add('billing-dialog');
    click('#email-hub-templates',()=>BillingMail.templates(kind==='quote'?'quotes':'invoices'));click('#email-hub-reminders',()=>BillingMail.reminders());click('#email-hub-delivery',emailForm);click('#email-hub-defaults',defaultsForm);
  }
  const run = async fn => { try { await fn(); } catch (error) { toast(error.message); } };
  const dueDate = (date, days) => {const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Number(days));return d.toISOString().slice(0,10);};
  async function loadOwner() {
    [clients, services, config] = await Promise.all([api('billing/clients'),api('billing/services'),api('billing/settings')]);
  }
  function table(data) {
    const direction=keys=>keys.includes(sortKey)?(sortDirection===1?'ascending':'descending'):'none';
    const sort=(key,text)=>`<button type="button" class="sort-button" data-sort="${key}" aria-pressed="${sortKey===key}">${text} ${sortKey===key?(sortDirection===1?'↑':'↓'):'↕'}</button>`;
    return `<div class="table-wrap"><table><thead><tr><th data-label="Document / client" aria-sort="${direction(['number','client'])}"><div class="column-sort">${sort('number','Number')}${sort('client','Client')}</div></th><th>Description</th><th aria-sort="${direction(['status'])}">${sort('status','Status')}</th><th data-label="Dates" aria-sort="${direction(['issue_date',kind==='invoice'?'paid_date':'due_date'])}"><div class="column-sort">${sort('issue_date','Issued')}${sort(kind==='invoice'?'paid_date':'due_date',kind==='invoice'?'Paid':'Valid until')}</div></th><th data-label="Amount" class="right" aria-sort="${direction(['total_cents','balance_cents'])}"><div class="column-sort">${sort('total_cents','Total')}${kind==='invoice'?sort('balance_cents','Balance'):''}</div></th><th></th></tr></thead><tbody>${data.map(d=>`<tr><td><strong class="billing-number">${esc(d.number)}</strong><span class="client-cell"><span class="client-avatar">${esc(d.client.name.slice(0,2).toUpperCase())}</span>${esc(d.client.name)}</span></td><td class="billing-description">${esc(d.reference||d.description||'—')}</td><td>${badge(d)}</td><td class="billing-dates">${esc(dateAU(d.issue_date))}<small>${kind==='invoice'?'Paid':'Valid until'} ${esc(dateAU((kind==='invoice'?d.paid_date:d.due_date)||'—'))}</small></td><td class="right billing-amount"><strong>${money(d.total_cents)}</strong>${kind==='invoice'?`<small>Balance ${d.state==='void'?'—':money(d.balance_cents)}</small>`:''}</td><td><button class="ghost view-doc" data-id="${d.id}">Open ↗</button>${actionMenu('Document actions for '+d.number,`<button class="view-doc" data-id="${d.id}">View document</button><a href="/api/billing/documents/${d.id}/pdf">Download PDF</a>`)}</td></tr>`).join('')}</tbody></table>${!data.length?`<div class="empty"><h2>No matching ${kind==='quote'?'quotes':'invoices'}</h2><p>Try another filter${bookkeeper()?' or create a new document':''}.</p></div>`:''}</div>`;
  }
  function refreshTable() {
    const bounds=dateFilter==='all'?null:fyBounds(dateFilter);
    const filtered=docs.filter(d=>d.kind===kind&&(status==='all'||d.status===status)&&(!clientFilter||String(d.client_id)===clientFilter)&&(!bounds||d.issue_date>=bounds[0]&&d.issue_date<=bounds[1])&&(!search||(d.number+' '+d.client.name+' '+d.reference+' '+(d.description||'')).toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>{const av=sortKey==='client'?a.client.name:a[sortKey]??'',bv=sortKey==='client'?b.client.name:b[sortKey]??'';return sortDirection*(typeof av==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true}));});
    $('#billing-table').innerHTML=table(filtered);$('#billing-count').textContent=`${filtered.length} ${kind==='quote'?'quotes':'invoices'} · AUD`;
    click('.view-doc',b=>view(Number(b.dataset.id)));
    document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{sortDirection=sortKey===b.dataset.sort?-sortDirection:1;sortKey=b.dataset.sort;refreshTable();});
  }
  async function documents(type) {
    kind=type;
    const title=type==='quote'?'Quotes':'Invoices',sub=type==='quote'?'Create, send and turn accepted quotes into invoices.':'Create, send and keep track of payments.';
    $('#content').innerHTML=heading(title,sub)+navigation(type==='quote'?'quotes':'invoices')+'<p class="muted">Loading documents…</p>';bindNavigation();
    await run(async()=>{
      const loaded=await api('billing/documents');if(page!==(type==='quote'?'quotes':'invoices'))return;docs=loaded;kind=type;
      const invoices=docs.filter(d=>d.kind==='invoice'&&d.state==='issued');
      const quotes=docs.filter(d=>d.kind==='quote');
      const metrics=WorkspaceUI.metrics(type==='invoice'?[
       ['Outstanding',money(invoices.reduce((n,d)=>n+d.balance_cents,0)),'Issued invoices · All dates','file'],
       ['Overdue',money(invoices.filter(d=>d.status==='overdue').reduce((n,d)=>n+d.balance_cents,0)),'Past their due date · All dates','clock'],
       ['Payments recorded',money(invoices.reduce((n,d)=>n+d.paid_cents,0)),'Issued invoices · All dates','check'],
       ['Draft invoices',docs.filter(d=>d.kind==='invoice'&&d.state==='draft').length,'Ready to edit and issue','file']
      ]:[['Draft quotes',quotes.filter(d=>d.state==='draft').length,'Saved for editing','file'],['Issued quotes',quotes.filter(d=>d.state==='issued').length,'Awaiting a client decision','mail'],['Accepted quotes',quotes.filter(d=>d.state==='accepted').length,'Available to convert to invoices','check']]);
      const clientOptions=[...new Map(docs.filter(d=>d.kind===kind).map(d=>[String(d.client_id),d.client.name]))];
      const years=new Set([Number(today().slice(0,4))-(Number(today().slice(5,7))<7?1:0)]);docs.forEach(d=>years.add(Number(d.issue_date.slice(0,4))-(Number(d.issue_date.slice(5,7))<7?1:0)));
      $('#content').innerHTML=heading(title,sub,bookkeeper()?`<button id="new-document">+ New ${type}</button>`:'<span class="pill">Read-only access</span>')+navigation(type==='quote'?'quotes':'invoices')+metrics+`<div class="toolbar billing-toolbar"><select id="billing-client" aria-label="Filter by client"><option value="">All clients</option>${clientOptions.map(([id,name])=>`<option value="${id}" ${id===clientFilter?'selected':''}>${esc(name)}</option>`).join('')}</select><select id="billing-status" aria-label="Document status">${['all','draft',...(type==='invoice'?['unpaid','part_paid','overdue','paid']:['issued','accepted','declined','converted']),'void'].map(v=>`<option value="${v}">${v==='all'?'All statuses':label(v)}</option>`).join('')}</select><select id="billing-dates" aria-label="Document financial year"><option value="all">All time</option>${[...years].sort((a,b)=>b-a).map(y=>`<option value="${y}">FY ${y}–${String(y+1).slice(-2)}</option>`).join('')}</select><input id="billing-search" aria-label="Search documents" placeholder="Search invoices, clients or descriptions…" value="${esc(search)}"></div><section class="billing-table" id="billing-table"></section><p class="footnote" id="billing-count"></p><p class="footnote">Summary totals include all dates. Date paid is the final recorded payment date for fully paid invoices.</p>`;
      if(![...$('#billing-status').options].some(o=>o.value===status))status='all';
      if(!clientOptions.some(([id])=>id===clientFilter))clientFilter='';
      if(![...$('#billing-dates').options].some(o=>o.value===dateFilter))dateFilter='all';
      $('#billing-status').value=status;$('#billing-dates').value=dateFilter;$('#billing-client').value=clientFilter;
      $('#billing-status').onchange=e=>{status=e.target.value;refreshTable();};$('#billing-dates').onchange=e=>{dateFilter=e.target.value;refreshTable();};$('#billing-client').onchange=e=>{clientFilter=e.target.value;refreshTable();};$('#billing-search').oninput=e=>{search=e.target.value;refreshTable();};
      click('#new-document',()=>edit(null,type));bindNavigation();refreshTable();
    });
  }
  async function edit(doc=null,type='invoice') {
    await BillingWorkspace.leave();
    await loadOwner();
    const recovery=await BillingWorkspace.recover(doc,type);
    const active=clients.filter(c=>!c.archived||c.id===doc?.client_id);
    if(!active.length){await clientForm();return;}
    const seller=config.business;
    const newInvoice=!doc&&type==='invoice';
    const original=doc||{due_date_manual:false,kind:type,client_id:newInvoice?'':active[0].id,issue_date:today(),due_date:newInvoice?'':dueDate(today(),config.defaults.quote_valid_days),tax_mode:seller.gst_registered?'exclusive':'none',reminders_enabled:true,notes:config.defaults[type+'_notes'],payment_details:config.defaults.invoice_payment_details,lines:[{description:'',quantity:'1',unit_price:'',discount:'0',tax:seller.gst_registered?'gst':'none'}]};
    const d={...original,...(recovery.conflict?{}:recovery.payload||{})};
    if(newInvoice&&(!recovery.payload?.client_selected||!active.some(client=>String(client.id)===String(d.client_id)))){
      d.client_id='';
      d.billing_contact_id=null;
      if(!d.due_date_manual)d.due_date='';
    }
    const title=doc?`Edit ${doc.number}`:`New ${type}`;
    billingModal(title,`<form id="document-form"><div class="grid2">${select('Client','client_id',[['','Select a client'],...active.map(c=>[c.id,c.name])],d.client_id)}${type==='invoice'?'<div id="billing-contact-picker"></div>':''}${type==='invoice'?field('Invoice number'+(doc?'':' (optional)'),'number','text',d.number||'',`${doc?'required ':''}maxlength="50" placeholder="Automatic, or enter a number"`):''}${field('Reference / purchase order','reference','text',d.reference||'','maxlength="100"')}${field('Issue date','issue_date','date',d.issue_date,'required')}${field(type==='quote'?'Valid until':'Due date','due_date','date',d.due_date,'required')}<div class="field"><span id="due-date-mode" class="footnote"></span><button type="button" class="ghost" id="due-date-auto">Use payment terms</button></div>${select('GST treatment','tax_mode',seller.gst_registered?[['exclusive','Prices exclude GST'],['inclusive','Prices include GST'],['none','No GST']]:[['none','No GST — not GST registered']],d.tax_mode)}</div><div class="line-heading"><h3>Line items</h3>${services.length?select('Add a saved service','add_service',[['','Choose a service…'],...services.map(s=>[s.id,s.description.slice(0,65)])]):''}</div><div id="invoice-lines"></div><button type="button" class="secondary" id="add-line">+ Add line</button>${type==='invoice'?'<button type="button" class="secondary" id="add-billable-cost">Add billable expense</button><div id="invoice-expense-picker" hidden></div>':''}<p class="line-summary" id="line-summary"></p>${area('notes','Notes & terms',d.notes)}${type==='invoice'?area('payment_details','Payment instructions (bank details, reference)',d.payment_details,2000)+(config.defaults.invoice_payment_details?'<button type="button" class="ghost" id="use-default-payment-details">Use default payment instructions</button>':''):''}${type==='invoice'&&owner()?`<section class="invoice-reminder-summary">${check('reminders_enabled','Automatic reminders for this invoice',d.reminders_enabled)}<p class="footnote">Customise the schedule and email wording in Reminder options after saving. Turning this off affects only this invoice.</p></section>`:''}<p class="footnote">${doc?.state==='issued'?'Save your corrections, then reissue the invoice. Previously sent copies remain in email history.':'Save a draft to preview the PDF, then issue or email it.'}</p><div class="modal-footer"><button type="submit">${doc?.state==='issued'?'Save changes':'Save draft'}</button></div></form>`);
    $('#modal').classList.add('billing-dialog');
    click('#use-default-payment-details',()=>{
      const instructions=$('#payment_details');
      instructions.value=config.defaults.invoice_payment_details;
      instructions.dispatchEvent(new Event('input',{bubbles:true}));
    });
    if(doc?.kind==='invoice'&&doc.state==='draft'){
      const instructions=$('#payment_details'),defaultText=config.defaults.invoice_payment_details;
      const comparable=value=>String(value??'').replace(/\r\n?/g,'\n').trim();
      const note=document.createElement('p');
      note.className='notice payment-details-review';note.setAttribute('role','status');
      note.textContent='Payment instructions differ from your current default. Use the default or keep the saved instructions if they are intentional.';
      instructions.closest('.field').after(note);
      const review=()=>{note.hidden=comparable(instructions.value)===comparable(defaultText);};
      instructions.addEventListener('input',review);review();
    }
    $('#client_id').required=true;
    const selectedClient=()=>active.find(client=>String(client.id)===$('#client_id').value);
    const contactLabel=contact=>[contact.name,contact.department,contact.email].filter(Boolean).join(' · ');
    function chooseContact(selected){
      const picker=$('#billing-contact-picker');
      if(!picker)return;
      const client=selectedClient();
      const contacts=client?.contacts||[];
      const sameClient=doc&&String(doc.client_id)===$('#client_id').value;
      const stored=sameClient?doc.billing_contact_id:null;
      const choices=[['','Client billing details'],...contacts.map(c=>[c.id,contactLabel(c)])];
      if(stored&&!contacts.some(c=>c.id===stored))choices.push([stored,doc.client.contact+' · Saved invoice contact']);
      picker.innerHTML=select('Billing contact','billing_contact_id',choices,
        selected===undefined?(contacts.find(c=>c.is_default)?.id||''):(selected??''));
      picker.hidden=choices.length===1;
    }
    chooseContact(d.billing_contact_id);
    const lines=$('#invoice-lines');
    function addLine(item={}) {
      const row=document.createElement('div');row.className='invoice-line';
      if(item.source_expense_id)row.dataset.expenseId=item.source_expense_id;
      row.innerHTML=`<div class="field line-description"><label>Description</label><textarea class="li-description" required maxlength="1000" aria-label="Line description">${esc(item.description||'')}</textarea></div><div class="field"><label>Quantity</label><input class="li-quantity" type="number" min="0.0001" max="100000" step="0.0001" required value="${esc(item.quantity||'1')}" aria-label="Quantity"></div><div class="field"><label>Type</label><select class="li-unit" aria-label="Quantity type">${BillingWorkspace.units(item.quantity_type).map(v=>`<option value="${esc(v)}" ${v===(item.quantity_type||'Units')?'selected':''}>${esc(v)}</option>`).join('')}</select></div><div class="field"><label>Unit AUD</label><input class="li-price" type="number" min="0" max="10000000" step="0.01" required value="${esc(item.unit_price??'')}" aria-label="Unit price"></div><div class="field"><label>Discount %</label><input class="li-discount" type="number" min="0" max="100" step="0.01" value="${esc(item.discount||'0')}" aria-label="Discount percentage"></div><div class="field"><label>GST</label><select class="li-tax" aria-label="Line GST"><option value="gst">10%</option><option value="gst_free">GST-free</option><option value="none">No GST</option></select></div><button type="button" class="ghost remove-line" aria-label="Remove line">✕</button>`;
      row.querySelector('.li-tax').value=item.tax||($('#tax_mode').value==='none'?'none':'gst');
      row.querySelector('.remove-line').onclick=()=>{row.remove();totals();};
      row.oninput=totals;row.onchange=totals;lines.append(row);totals();
    }
    const getLines=()=>[...lines.children].map(row=>({description:row.querySelector('.li-description').value,quantity:row.querySelector('.li-quantity').value,quantity_type:row.querySelector('.li-unit').value,unit_price:row.querySelector('.li-price').value,discount:row.querySelector('.li-discount').value||'0',tax:row.querySelector('.li-tax').value,...(row.dataset.expenseId?{source_expense_id:Number(row.dataset.expenseId)}:{})}));
    function totals(){let net=0,gst=0;const mode=$('#tax_mode').value;for(const l of getLines()){const amount=Math.round(Number(l.quantity)*Number(l.unit_price)*100*(1-Number(l.discount)/100));const tax=l.tax==='gst'&&mode!=='none'?Math.round(mode==='inclusive'?amount/11:amount/10):0;net+=mode==='inclusive'?amount-tax:amount;gst+=tax;}$('#line-summary').textContent=`Draft estimate · Subtotal ${money(net)} + GST ${money(gst)} = ${money(net+gst)}`;}
    d.lines.forEach(addLine);
    $('#tax_mode').onchange=totals;
    let manualDue=Boolean(d.due_date_manual??true);
    const mode=()=>{$('#due-date-mode').textContent=manualDue?'Manual due date':'Calculated from payment terms';$('#due-date-auto').hidden=!manualDue;};
    const recalculate=()=>{
      if(manualDue)return;
      const client=selectedClient();
      if(type==='invoice'&&!client){$('#due_date').value='';return;}
      try{
        const issued=dateValue($('#issue_date'));
        const terms=type==='quote'?config.defaults.quote_valid_days
          :d.schedule_id&&String(d.client_id)===$('#client_id').value?d.due_terms_days:client.terms;
        if(issued)$('#due_date').value=dateAU(dueDate(issued,terms));
        normaliseDateInput($('#due_date'));
      }catch(_){/* Keep incomplete typed dates until valid. */}
    };
    const syncClient=()=>{
      const button=$('#add-billable-cost');
      if(button)button.disabled=!selectedClient();
    };
    syncClient();
    $('#due_date').addEventListener('input',()=>{manualDue=true;mode();});$('#due_date').addEventListener('change',()=>{manualDue=true;mode();});
    $('#issue_date').addEventListener('input',recalculate);$('#issue_date').addEventListener('change',recalculate);$('#client_id').onchange=()=>{chooseContact();syncClient();recalculate();if($('#invoice-expense-picker'))$('#invoice-expense-picker').hidden=true;};
    click('#due-date-auto',()=>{manualDue=false;recalculate();mode();});mode();
    click('#add-billable-cost',async()=>{
      try{
        const picker=$('#invoice-expense-picker'),client=$('#client_id').value;
        const choices=await api('billing/billable-expenses?client_id='+encodeURIComponent(client));
        if(!picker.isConnected||$('#client_id').value!==client)return;
        const listed=new Set(getLines().map(line=>line.source_expense_id));
        const available=choices.filter(e=>!listed.has(e.id));
        picker.hidden=false;
        picker.innerHTML=available.length?select('Unbilled expense','invoice-cost-select',[['','Choose an expense'],...available.map(e=>[e.id,`${dateAU(e.date)} · ${e.merchant} · ${money(e.amount_cents)}`])]):'<p class="footnote">This client has no other unbilled expenses.</p>';
        if(!available.length)return;
        $('#invoice-cost-select').onchange=e=>{
          const expense=available.find(item=>String(item.id)===e.target.value);
          if(!expense)return;
          const empty=lines.children.length===1&&!lines.firstElementChild.querySelector('.li-description').value.trim()&&!lines.firstElementChild.querySelector('.li-price').value;
          if(empty)lines.firstElementChild.remove();
          if(lines.children.length>=100)return toast('Maximum 100 lines.');
          addLine({description:expense.merchant+' · '+dateAU(expense.date),unit_price:(expense.amount_cents/100).toFixed(2),source_expense_id:expense.id});
          picker.hidden=true;
        };
      }catch(e){toast(e.message);}
    });
    click('#add-line',()=>{if(lines.children.length>=100)return toast('Maximum 100 lines.');addLine();});
    if($('#add_service'))$('#add_service').onchange=e=>{const s=services.find(s=>String(s.id)===e.target.value);if(s)addLine({description:s.description,unit_price:(s.unit_cents/100).toFixed(2),tax:s.tax,quantity_type:s.quantity_type});e.target.value='';};
    formHandler('#document-form',async(data,form)=>{
      let result;
      try{
        data.kind=type;data.due_date_manual=manualDue;
        if(type==='invoice'&&owner())data.reminders_enabled=form.elements.reminders_enabled.checked;
        data.lines=getLines();
        if(!data.client_id)throw Error('Select the client for this document.');
        if(doc)data.version=doc.version;
        Object.assign(data,await BillingWorkspace.beforeSubmit());
        result=await api('billing/documents'+(doc?'/'+doc.id:''),data,doc?'PUT':'POST');
      }catch(e){BillingWorkspace.resume();throw e;}
      BillingWorkspace.complete();
      const id=doc?doc.id:result.id;
      try{
        if(type==='invoice'&&(!doc||doc.state==='draft')){
          // Replace the editor directly with the saved preview, without a list
          // navigation dismissing the preview between saving and issuing.
          if(await view(id,{showPreview:true,stillHere:()=>form.isConnected})){
            void documents('invoice');
          }
        }else{
          await navigate(type==='quote'?'quotes':'invoices');await view(id);
        }
      }catch(e){
        // Saving succeeded. Never present this as a failed save or allow a retry
        // of the original create operation just because the preview failed.
        if(form.isConnected)await navigate(type==='quote'?'quotes':'invoices');
        toast('Saved, but the preview could not open. Open the document from the list to retry.');
      }
    });
    const form=$('#document-form');
    await BillingWorkspace.mount({doc,type,title,recovery,form,gather:(loose=false)=>{const data=loose?Object.fromEntries(new FormData(form)):formData(form);if(loose)form.querySelectorAll('[data-date=au]').forEach(el=>{try{data[el.name]=dateValue(el);}catch{data[el.name]=el.value;}});return {...data,kind:type,client_selected:!!data.client_id,due_date_manual:manualDue,reminders_enabled:form.elements.reminders_enabled?.checked??false,lines:getLines(),...(doc?{version:doc.version}:{})};}});
  }
  async function view(id,{showPreview=false,stillHere=()=>true}={}) {
    const d=await api(`billing/documents/${id}`);
    if(!stillHere())return false;
    showPreview=d.kind==='invoice'&&(showPreview||d.state==='draft');
    const isDraft=d.state==='draft', canEditInvoice=d.kind==='invoice'&&['draft','issued'].includes(d.state)&&!(d.paid_cents>0&&d.balance_cents<=0), canSend=!['void','declined','converted'].includes(d.state);
    let buttons=link('↓ Download PDF',`/api/billing/documents/${id}/pdf`);
    if(d.kind==='invoice'&&d.state==='issued'&&d.paid_cents>0)buttons+=link('Download payment receipt',`/api/billing/documents/${id}/receipt`);
    if(bookkeeper()){
      if(canEditInvoice||isDraft)buttons+='<button class="secondary" id="edit-document">Edit</button>';
      if(isDraft||d.needs_reissue)buttons+=`<button class="secondary" id="issue-document">${d.needs_reissue?'Reissue invoice':'Issue without email'}</button>`;
      if(d.kind==='quote'&&!isDraft&&!d.online_acceptance?.accepted_at&&!['void','converted'].includes(d.state))buttons+='<button class="secondary" id="edit-wording">Edit wording</button>';
      if(canSend&&owner())buttons+=`<button id="send-document">${d.needs_reissue?'Reissue & email':isDraft?'Issue & email':'Email '+d.kind}</button>`;
      if(d.kind==='invoice'&&d.state==='issued'&&d.balance_cents>0&&!d.needs_reissue)buttons+='<button class="secondary" id="pay-document">Record payment</button>';
      if(owner()&&d.kind==='invoice'&&d.state==='issued'&&d.balance_cents>0&&!d.needs_reissue)buttons+='<button class="secondary" id="remind-document">Send reminder</button>';
      if(owner()&&d.kind==='invoice'&&d.state==='issued'&&d.paid_cents>0)buttons+='<button class="secondary" id="receipt-document">Email payment receipt</button>';
      if(owner()&&d.kind==='invoice')buttons+='<button class="secondary" id="invoice-reminders">Reminder options</button>';
      if(d.kind==='quote'&&d.state==='issued')buttons+='<button id="accept-quote" class="secondary">Mark accepted</button><button id="decline-quote" class="secondary">Mark declined</button>';
      if(owner()&&d.online_acceptance?.linked)buttons+='<button id="revoke-quote-link" class="secondary">Disable acceptance link</button>';
      if(d.kind==='quote'&&d.state==='accepted')buttons+='<button id="convert-quote">Convert to invoice</button>';
    }
    if(owner()&&d.online_view&&!d.online_view.revoked)buttons+='<button id="revoke-view-link" class="secondary">Disable online view link</button>';
    const onlineView=d.online_view;
    const viewNotice=owner()&&onlineView?`<p class="notice">${onlineView.first_view_at?`First interactive online view: <strong>${esc(WorkspaceTime.stamp(onlineView.first_view_at))}</strong>. This does not identify the viewer.`:'No interactive online view recorded.'} ${onlineView.revoked?'Online view link disabled.':d.kind==='invoice'?`Link expires ${esc(WorkspaceTime.stamp(new Date(onlineView.expires*1000).toISOString()))}.`:''}</p>`:'';
    const acceptance=d.online_acceptance;
    const acceptanceNotice=acceptance?.accepted_at
      ? `<p class="notice">Accepted online by <strong>${esc(acceptance.accepted_name)}</strong> on ${esc(WorkspaceTime.stamp(acceptance.accepted_at))} · ${esc(acceptance.recipient)}</p>`
      : acceptance?.linked
        ? `<p class="notice">${d.state==='accepted'?'Client can view the accepted quote.':`Online acceptance link prepared for ${esc(acceptance.recipient)}.`}</p>`
        : '';
    billingModal(d.number,`${paymentDetailsNotice(d)}${viewNotice}${acceptanceNotice}${d.needs_reissue?'<p class="notice">Changes saved. Reissue this invoice to confirm the corrected version.</p>':''}<div class="document-heading"><div>${badge(d)}<h2>${esc(d.client.name)}</h2><p>${esc(d.client.email||'No client email saved')}</p></div><div class="right"><span class="muted">Total AUD</span><div class="metric">${money(d.total_cents)}</div>${d.kind==='invoice'?`<p>Balance ${money(d.balance_cents)}</p>`:''}</div></div><div class="actions document-actions">${buttons}</div>${showPreview?'<section class="invoice-live-preview" aria-label="Saved invoice PDF preview"><h3>PDF preview</h3><div id="saved-invoice-preview" aria-live="polite">Loading saved PDF…</div></section>':''}${owner()&&d.kind==='invoice'?BillingMail.invoiceReminderSummary(d):''}<div class="grid2 document-meta"><p><strong>Issue date</strong><br>${esc(dateAU(d.issue_date))}</p><p><strong>${d.kind==='quote'?'Valid until':'Due date'}</strong><br>${esc(dateAU(d.due_date))}</p></div><div class="table-wrap"><table><thead><tr><th>Description</th><th>Qty</th><th class="right">Unit</th><th>GST</th><th class="right">Total</th></tr></thead><tbody>${d.lines.map(l=>`<tr><td class="preserve-lines">${esc(l.description)}${Number(l.discount)?`<br><small>${esc(l.discount)}% discount</small>`:''}</td><td>${esc(l.quantity)}</td><td class="right">${money(Math.round(Number(l.unit_price)*100))}</td><td>${l.tax==='gst'?'10%':l.tax==='gst_free'?'GST-free':'No GST'}</td><td class="right">${money(l.total_cents)}</td></tr>`).join('')}</tbody></table></div><p class="right"><strong>Subtotal ${money(d.subtotal_cents)} · GST ${money(d.gst_cents)} · Total ${money(d.total_cents)}</strong></p><p class="footnote">${d.tax_mode==='inclusive'?'Unit prices include GST.':d.tax_mode==='exclusive'?'Unit prices exclude GST.':'No GST charged.'}</p>${d.reference?`<p>Reference: ${esc(d.reference)}</p>`:''}${d.payment_details?`<h3>Payment instructions</h3><p class="preserve-lines">${esc(d.payment_details)}</p>`:''}${d.notes?`<h3>Notes & terms</h3><p class="preserve-lines">${esc(d.notes)}</p>`:''}${d.payments.length?`<h3>Payment history</h3><div class="table-wrap"><table><thead><tr><th>Date</th><th>Reference</th><th>Amount</th><th></th></tr></thead><tbody>${d.payments.map(p=>`<tr><td>${esc(dateAU(p.date))}</td><td>${esc(p.reference)}${p.reversed_at?`<br><small>Reversed: ${esc(p.reversal_reason)}</small>`:''}</td><td>${money(p.amount_cents)}</td><td>${bookkeeper()&&!p.reversed_at?`<button class="ghost reverse-payment" data-id="${p.id}">Reverse record</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:''}${bookkeeper()?`<h3>Email history</h3>${d.emails.length?d.emails.map(e=>`<div class="email-history"><strong>${esc(e.state==='sent'?'Sent / mail server accepted':e.state)}</strong> · ${esc(e.recipient)}<br><small>${esc(dateAU(e.created_at))} · ${esc(e.subject)}</small>${e.error?`<p>${esc(e.error)}</p>`:''}${['sending','unknown'].includes(e.state)?`<button class="secondary resolve-email" data-id="${e.id}">Confirm delivery status</button>`:''}</div>`).join(''):'<p class="muted">No email has been sent for this document.</p>'}<div class="actions document-actions"><button class="secondary" id="duplicate-document">Duplicate as draft</button>${d.kind==='invoice'&&d.state!=='void'?'<button class="secondary" id="schedule-document">Make recurring</button>':''}${!isDraft&&!['void','converted'].includes(d.state)&&!d.paid_cents?'<button class="danger" id="void-document">Void document</button>':''}${d.kind==='invoice'||isDraft||d.state==='accepted'?`<button class="danger" id="delete-document">${d.kind==='invoice'?'Delete invoice':isDraft?'Delete draft':'Delete quote'}</button>`:''}</div>`:''}`);
    $('#modal').classList.add('billing-dialog');
    const preview=$('#saved-invoice-preview');
    if(preview)void renderSavedPreview(preview,d);
    const heading=$('#modal-heading');
    const action=async name=>{
      const stillHere=()=>heading.isConnected&&$('#modal').open;
      const r=await api(`billing/documents/${id}/action`,{action:name,version:d.version});
      if(stillHere())await view(r.id,{showPreview:String(r.id)===String(id)&&showPreview,stillHere});
      if(['invoices','quotes'].includes(page))documents(kind);
    };
    click('#edit-document',()=>edit(d,d.kind));click('#edit-wording',()=>editWording(d));
    click('#issue-document',async()=>{if(confirm(d.needs_reissue?'Reissue the corrected invoice? No email will be sent.':'Issue this document? No email will be sent.'))await action('issue');});
    click('#send-document',()=>compose(d,false));click('#remind-document',()=>compose(d,true));
    click('#pay-document',()=>payment(d));click('#receipt-document',()=>BillingMail.compose(d,'receipt'));click('#invoice-reminders',()=>BillingMail.invoiceReminders(d));if(owner()&&d.kind==='invoice')BillingMail.bindInvoiceReminderSummary(d);
    click('#revoke-view-link',async()=>{if(!confirm('Disable this document’s current online link?'))return;await api(`billing/documents/${id}/view-link`,{version:d.version},'DELETE');await view(id);toast('Online link disabled.');});
    click('#revoke-quote-link',async()=>{
      if(!confirm('Disable the client’s current quote link?'))return;
      await api(`billing/documents/${id}/acceptance-link`,{version:d.version},'DELETE');
      await view(id);
      toast('Acceptance link disabled.');
    });
    click('#accept-quote',()=>action('accepted'));click('#decline-quote',()=>action('declined'));click('#convert-quote',()=>action('convert'));
    click('#duplicate-document',()=>action('duplicate'));click('#schedule-document',()=>schedule(d));
    click('#void-document',async()=>{if(confirm('Void this document? It will be retained in your history.'))await action('void');});
    click('#delete-document',async()=>{
      let message=`Permanently delete ${d.kind} ${d.number} for ${d.client.name}?\n\nThis removes the document and its payment, wording and email history. This cannot be undone.${d.kind==='invoice'&&d.state!=='draft'?' Issued numbers stay in the sequence history.':''}`;
      if(d.paid_cents)message+=`\n\nRecorded payments of ${money(d.paid_cents)} will be removed from income and GST reports. This does not refund money.`;
      if(d.kind==='invoice')message+='\n\nLinked time entries will become available to invoice again. Recurring schedules will continue.';
      if(d.state==='accepted'&&d.kind==='quote')message+=' This removes the acceptance record and closes any client link.';
      if(d.source_quote)message+=' The original quote will return to Accepted.';
      if(!confirm(message))return;
      await api(`billing/documents/${id}`,{version:d.version},'DELETE');$('#modal').close();go(d.kind==='invoice'?'invoices':'quotes');toast(d.kind==='invoice'?'Invoice deleted.':isDraft?'Draft deleted.':'Quote deleted.');
    });
    click('.reverse-payment',async b=>{const reason=prompt('Reason for correcting this payment record? This does not refund money.');if(!reason)return;await api(`billing/payments/${b.dataset.id}/reverse`,{reason,version:d.version});await view(id);});
    click('.resolve-email',async b=>{billingModal('Confirm email delivery',`<p>Check your email provider’s sent or delivery logs first. An uncertain message may already have reached the client.</p><form id="resolve-form">${select('What did your provider confirm?','state',[['sent','Message was sent'],['failed','Message was not sent — allow retry']])}<button type="submit">Save confirmed status</button></form>`);formHandler('#resolve-form',async data=>{await api(`billing/emails/${b.dataset.id}/resolve`,data);await view(id);});});
    return true;
  }
  async function renderSavedPreview(panel,d){
    try{
      const result=await api(`billing/documents/${d.id}/pdf-preview?version=${d.version}`);
      if(!panel.isConnected||!$('#modal').open)return;
      const paper=document.createElement('img');
      paper.className='invoice-paper';
      paper.alt='Saved invoice PDF preview, first page';
      paper.src='data:image/png;base64,'+result.image;
      const children=[paper];
      if(result.pages>1){
        const count=document.createElement('p');
        count.className='footnote';
        count.textContent='Showing page 1 of '+result.pages+'. Download the PDF to see all pages.';
        children.push(count);
      }
      panel.replaceChildren(...children);
    }catch(e){
      if(!panel.isConnected||!$('#modal').open)return;
      panel.textContent=e.status===409?'This invoice changed. Close and reopen it to preview the current revision.':'Could not load the preview. The saved PDF is available above.';
    }
  }

  function editWording(d){
    billingModal(`Edit wording · ${esc(d.number)}`,`<form id="wording-form"><div class="notice">Update the text shown on this ${d.kind}. Amounts, GST, dates and payment records stay the same. Previously emailed PDFs stay as sent; email the updated document again if needed.</div>${field('Reference / purchase order','reference','text',d.reference,'maxlength="100"')}${d.lines.map((l,i)=>area('wording-line-'+i,'Line '+(i+1)+' description',l.description,1000)).join('')}${area('notes','Notes & terms',d.notes)}${d.kind==='invoice'?area('payment_details','Payment instructions',d.payment_details,2000):''}<div class="modal-footer"><button type="submit">Save wording</button></div></form>`);
    $('#modal').classList.add('billing-dialog');
    formHandler('#wording-form',async data=>{const descriptions=d.lines.map((_,i)=>data['wording-line-'+i]);await api(`billing/documents/${d.id}/wording`,{version:d.version,descriptions,reference:data.reference,notes:data.notes,payment_details:data.payment_details??d.payment_details},'PUT');await view(d.id);if(['invoices','quotes'].includes(page))await documents(d.kind);toast('Wording updated. Download or resend the updated PDF.');});
  }
  async function compose(d,reminder) { return BillingMail.compose(d,reminder?'reminder_manual':'document'); }
  function payment(d) {
    const key=requestKey();
    const form=`<form id="payment-form"><p>Balance due: <strong>${money(d.balance_cents)}</strong></p>
      <div class="grid2">
        ${field('Amount received (AUD)','amount','number',(d.balance_cents/100).toFixed(2),`required step="0.01" min="0.01" max="${d.balance_cents/100}"`)}
        ${field('Date received','date','date',today(),`required min="${d.issue_date}" max="${today()}"`)}
      </div>
      ${field('Payment reference / method','reference','text','','maxlength="200"')}
      <p class="footnote">Record a payment you have already received.</p>
      ${owner()?check('email_receipt','Prepare an email receipt after recording payment',false):''}
      <button type="submit">Record payment</button>
    </form>`;
    billingModal(`Payment for ${d.number}`,`<div class="billing-review-layout"><section class="billing-preview-paper"><h3>Payment receipt preview</h3>
      <div id="payment-preview" aria-live="polite"><p>Preparing receipt preview…</p></div>
      <div class="payment-preview-actions"><a id="payment-preview-download" class="button-link secondary" target="_blank" rel="noopener" hidden>Open full receipt PDF</a></div>
      </section>${form}</div>`);
    const dialog=$('#modal'), editor=$('#payment-form'), preview=$('#payment-preview'), download=$('#payment-preview-download');
    dialog.classList.add('billing-review-dialog');
    let timer, url='', revision=0;
    const clearPDF=()=>{
      if(url)URL.revokeObjectURL(url);
      url='';
      download.hidden=true;
      download.removeAttribute('href');
    };
    const cleanup=()=>{clearTimeout(timer);revision++;clearPDF();};
    dialog.addEventListener('close',cleanup,{once:true});
    async function redraw(snapshot){
      if(snapshot!==revision||!dialog.open||!preview.isConnected)return;
      try{
        const data=formData(editor);
        if(!data.amount||!data.date)throw Error('Enter the amount and date to preview the receipt.');
        const result=await api(`billing/documents/${d.id}/payments/preview`,{...data,version:d.version});
        if(snapshot!==revision||!dialog.open||!preview.isConnected)return;
        clearPDF();
        url=BillingWorkspace.pdfURL(result.pdf);
        preview.innerHTML=`<img class="billing-preview-image" src="data:image/png;base64,${result.image}" alt="Payment receipt preview, first page">`;
        download.href=url;
        download.hidden=false;
      }catch(error){
        if(snapshot===revision&&dialog.open&&preview.isConnected){
          clearPDF();
          preview.textContent=error.message;
        }
      }
    }
    const update=()=>{
      clearTimeout(timer);
      const snapshot=++revision;
      clearPDF();
      preview.textContent='Preparing receipt preview…';
      timer=setTimeout(()=>redraw(snapshot),300);
    };
    editor.addEventListener('input',update);
    redraw(++revision);
    formHandler('#payment-form',async(data,form)=>{
      const receipt=owner()&&form.elements.email_receipt.checked;
      await api(`billing/documents/${d.id}/payments`,{...data,version:d.version,request_key:key});
      cleanup();
      dialog.removeEventListener('close',cleanup);
      if(receipt)await BillingMail.compose(await api(`billing/documents/${d.id}`),'receipt');else await view(d.id);
      if(page==='invoices')documents('invoice');
    });
  }
  async function clientsPage() {
    $('#content').innerHTML=heading('Clients','Client details, payment terms and billing history.','<button id="add-client" disabled>+ Add client</button>')+navigation('clients');bindNavigation();
    await run(async()=>{await loadOwner();if(page!=='clients')return;$('#content').insertAdjacentHTML('beforeend',WorkspaceUI.metrics([['Active clients',clients.filter(c=>!c.archived).length,'Available on new invoices and quotes','user'],['Archived clients',clients.filter(c=>c.archived).length,'Billing history remains available','folder']])+WorkspaceUI.searchBar('client-search','Search clients',clients.length+' clients')+`<section class="panel table-wrap"><table><thead><tr><th>Client</th><th>Contact</th><th>Terms</th><th>Status</th><th></th></tr></thead><tbody>${clients.map(c=>`<tr><td><span class="client-name"><span class="client-avatar">${esc(c.name.slice(0,2).toUpperCase())}</span><span><strong>${esc(c.name)}</strong><small>${esc(c.abn)}</small></span></span></td><td>${esc(c.contact)}<br><small>${esc(c.email)}${c.phone?' · '+esc(c.phone):''}</small></td><td>${c.terms} days</td><td><span class="pill ${c.archived?'':'business'}">${c.archived?'Archived':'Active'}</span></td><td><button class="ghost edit-client" data-id="${c.id}">${bookkeeper()?'Edit':'View'}</button><button class="ghost client-invoices" data-id="${c.id}">Invoices ↗</button><button class="ghost client-statement" data-id="${c.id}">Statement ↗</button></td></tr>`).join('')}</tbody></table>${clients.length?'':'<div class="empty"><h2>Your first client starts here</h2><p>Add a name and billing email to get started.</p></div>'}</section>`);WorkspaceUI.filterTable('client-search','#content tbody tr');click('#add-client',()=>clientForm());$('#add-client').disabled=!bookkeeper();click('.edit-client',b=>clientForm(clients.find(c=>c.id===Number(b.dataset.id))));click('.client-statement',b=>BillingMail.statement(Number(b.dataset.id)));click('.client-invoices',b=>{clientFilter=b.dataset.id;status='all';search='';go('invoices');});});
  }
  async function clientForm(c=null) {
    if(!config.business)await loadOwner();
    const x=c||{terms:config.business.terms};
    billingModal(c?'Edit client':'Add a client',`<form id="client-form"><div class="grid2">${field('Client / business name','name','text',x.name||'','required maxlength="200"')}${field('Contact person','contact','text',x.contact||'','maxlength="200"')}${field('Billing email','email','email',x.email||'','maxlength="254"')}${field('Client phone (optional)','phone','tel',x.phone||'','maxlength="60"')}${field('ABN (optional)','abn','text',x.abn||'','maxlength="50"')}${field('Payment terms (days)','terms','number',x.terms,'required min="0" max="365"')}</div>${area('address','Billing address',x.address||'',2000)}${area('notes','Internal notes',x.notes||'',3000)}<section class="client-contacts"><h3>Billing contacts</h3><label class="check"><input type="radio" name="default_contact" value="" checked> Use client billing details by default</label><div id="client-contacts"></div><button type="button" class="secondary" id="add-billing-contact">+ Add billing contact</button></section>${c?check('archived','Archive client',x.archived):''}<div class="modal-footer"><button type="submit">Save client</button></div></form>`);
    let contactNumber=0;
    const contacts=$('#client-contacts');
    function addContact(contact={}){
      const key=++contactNumber,row=document.createElement('fieldset');
      row.className='client-contact';
      row.dataset.contactId=contact.id||'';
      row.innerHTML=`<legend>Billing contact</legend><div class="grid2">${[
        ['name','Name','text',200],['department','Department','text',200],
        ['email','Contact email','email',254],['phone','Contact phone','tel',60]
      ].map(([key,label,type,length])=>`<div class="field"><label>${label}<input data-contact="${key}" type="${type}" maxlength="${length}" value="${esc(contact[key]||'')}"></label></div>`).join('')}</div>
      <div class="settings-options"><label class="check"><input type="radio" name="default_contact" value="${key}" ${contact.is_default?'checked':''}> Default billing contact</label><button type="button" class="ghost remove-contact">Remove contact</button></div>`;
      contacts.append(row);
      row.querySelector('.remove-contact').onclick=()=>{
        if(row.querySelector('[name=default_contact]').checked)$('#client-form [name=default_contact][value=""]').checked=true;
        row.remove();
      };
      return row;
    }
    for(const contact of x.contacts||[])addContact(contact);
    bind('#add-billing-contact',()=>addContact().querySelector('input').focus());
    if(!bookkeeper()){document.querySelectorAll('#client-form input,#client-form textarea,#client-form button').forEach(el=>el.disabled=true);return;}
    formHandler('#client-form',async(data,form)=>{data.archived=Boolean(form.elements.archived?.checked);
      delete data.default_contact;
      data.contacts=[...contacts.children].map(row=>({
        ...(row.dataset.contactId?{id:Number(row.dataset.contactId)}:{}),
        ...Object.fromEntries([...row.querySelectorAll('[data-contact]')].map(input=>[input.dataset.contact,input.value])),
        is_default:row.querySelector('[name=default_contact]').checked
      }));
      await api('billing/clients'+(c?'/'+c.id:''),data,c?'PUT':'POST');$('#modal').close();if(page==='clients')clientsPage();else toast('Client saved. You can now create the document.');});
  }
  async function settingsPage() {
    await run(async()=>{
      await loadOwner();if(page!=='settings')return;
      $('#settings-business-cards').innerHTML=`
       ${Features.enabled('business')?`<section class="card billing-settings"><h3>Business & invoices</h3><p class="muted">${esc(config.business.name||'Add your business details when you are ready to issue invoices.')}</p><div class="settings-options"><button class="secondary" id="business-settings">Business profile →</button><button class="secondary" id="design-settings">Invoice design →</button><button class="secondary" id="wording-settings">Invoice & quote defaults →</button><button class="secondary" id="service-settings">Services & prices →</button></div></section>`:''}
       <section class="card billing-settings"><h3>Email settings</h3><p class="muted">${config.email.host?'Sending from '+esc(config.email.from_email):'Connect your email account to send client emails and account invitations.'}</p><div class="settings-options"><button class="secondary" id="mail-settings">Email delivery (SMTP) →</button>${Features.enabled('business')?'<button class="secondary" id="email-templates-settings">Email templates →</button><button class="secondary" id="reminder-settings">Automatic invoice reminders →</button>':''}</div><p class="footnote">Email delivery includes the option to send yourself a copy. Templates control message wording; reminders control when messages are sent.</p></section>`;
      const emailCard=$('#settings-business-cards .billing-settings:last-child');if(emailCard)$('#settings-email-cards').append(emailCard);click('#design-settings',()=>BillingWorkspace.design());click('#business-settings',businessForm);click('#wording-settings',defaultsForm);click('#mail-settings',emailForm);click('#email-templates-settings',()=>BillingMail.templates());click('#reminder-settings',()=>BillingMail.reminders());click('#service-settings',()=>go('services'));
    });
  }
  async function defaultsForm(){
    await loadOwner();const d=config.defaults;
    billingModal('Invoice & quote defaults',`<form id="defaults-form"><p class="notice">New drafts start with these words. Existing documents keep their saved text, which you can edit individually.</p><h3>Invoices</h3>${area('invoice_notes','Default invoice notes & terms',d.invoice_notes)}${area('invoice_payment_details','Default payment instructions (account name, BSB, account number)',d.invoice_payment_details,2000)}<hr class="subtle-line"><h3>Quotes</h3>${field('Quote validity (days)','quote_valid_days','number',d.quote_valid_days,'required min="0" max="365"')}${area('quote_notes','Default quote notes & terms',d.quote_notes)}<p class="footnote">Invoice due dates use each client’s payment terms. Repeating invoices retain the wording saved in their schedule. Set client email wording in Settings → Email templates.</p><button type="submit">Save wording defaults</button></form>`);
    formHandler('#defaults-form',async data=>{await api('billing/document-defaults',data,'PUT');$('#modal').close();toast('Wording defaults saved.');});
  }
  async function businessForm() {
    await loadOwner();const b=config.business;
    billingModal('Business profile & branding',`<form id="business-form"><div class="grid2">${field('Business / trading name','name','text',b.name,'required maxlength="200"')}${field('ABN','abn','text',b.abn,'maxlength="50"')}${field('Business email shown on invoices','email','email',b.email)}${field('Phone','phone','text',b.phone)}${field('Default payment terms (days)','terms','number',b.terms,'min="0" max="365" required')}${field('Brand colour','accent','color',b.accent)}${field('Invoice number prefix','invoice_prefix','text',b.invoice_prefix,'required maxlength="12"')}${field('Quote number prefix','quote_prefix','text',b.quote_prefix,'required maxlength="12"')}</div>${check('gst_registered','My business is registered for GST',b.gst_registered)}${area('address','Business address',b.address,2000)}<p class="footnote">Configure invoice and quote text in Settings → Invoice & quote defaults.</p><p class="footnote">These details apply to new drafts. Edit and save an existing draft to refresh its business details. Issued invoices retain their original details.</p><button type="submit">Save business details</button></form><hr class="subtle-line"><h3>Business logo</h3>${b.logo?`<img class="business-logo" alt="Current business logo" src="data:image/png;base64,${esc(b.logo)}">`:''}<input id="logo-file" aria-label="Choose business logo" type="file" accept="image/png,image/jpeg,image/webp"><p class="footnote">Save business details before uploading a logo. PNG, JPEG or WebP · up to 2 MB</p>${b.logo?'<button class="secondary" id="remove-logo">Remove logo</button>':''}`);
    formHandler('#business-form',async(data,form)=>{data.gst_registered=form.elements.gst_registered.checked;const saved=await api('billing/settings',data,'PUT');S.business_name=saved.business.name;$('#modal').close();go('settings');toast('Business details saved.');});
    $('#logo-file').onchange=()=>run(async()=>{const file=$('#logo-file').files[0];if(!file)return;const fd=new FormData();fd.append('file',file);await api('billing/logo',fd);toast('Logo saved.');await businessForm();});
    click('#remove-logo',async()=>{await api('billing/logo',{},'DELETE');await businessForm();});
  }
  async function emailForm() {
    await loadOwner();const e=config.email;
    billingModal('Your email account',`<form id="mail-form"><div class="notice">Enter your provider’s SMTP details. Use an app password where your provider requires one. OAuth-only accounts need an SMTP relay or other SMTP access enabled by the provider.</div><div class="grid2">${field('SMTP host','host','text',e.host,'placeholder="smtp.example.com" maxlength="253"')}${field('SMTP port','port','number',e.port,'required min="1" max="65535"')}${select('Connection security','security',[['starttls','STARTTLS (usually 587)'],['ssl','SSL/TLS (usually 465)']],e.security)}${field('SMTP username','username','text',e.username,'autocomplete="off"')}${field(config.password_saved?'Password saved — leave blank to keep':'SMTP password / app password','smtp_password','password','','autocomplete="new-password" maxlength="2048"')}${field('Sender name','from_name','text',e.from_name)}${field('Sender email','from_email','email',e.from_email)}${field('Reply-to email (optional)','reply_to','email',e.reply_to)}</div>${check('copy_self','Send me a copy by default',e.copy_self)}${field('Copy email address (optional)','copy_email','email',e.copy_email||'',`maxlength="254" placeholder="${esc(S.user.email)}"`)}<p class="footnote">Sets the default for client emails and automatic reminders. You can turn the copy on or off before sending an individual email. Leave the copy address blank to use your account email. Account invitations and SMTP test messages are excluded.</p>${check('clear_password','Remove the saved SMTP password')}<p class="footnote">Set invoice, quote, reminder, receipt and statement messages in Settings → Email templates. You can also edit each email before sending.</p><p class="footnote">Your password is encrypted in appdata and is never displayed after saving. These settings do not read your inbox.</p><button type="submit">Save email settings</button></form><hr class="subtle-line"><button class="secondary" id="test-mail" ${e.host&&e.from_email?'':'disabled'}>Send test email to ${esc(e.from_email||'your sender address')}</button><p class="footnote">Save changes before testing. A test sends one message to the saved sender address.</p>`);
    formHandler('#mail-form',async(data,form)=>{data.copy_self=form.elements.copy_self.checked;data.clear_password=form.elements.clear_password.checked;data.password=data.smtp_password;delete data.smtp_password;await api('billing/email-settings',data,'PUT');toast('Email settings saved.');await emailForm();});
    click('#test-mail',async()=>{if(!confirm(`Send a test email to ${e.from_email} using the saved settings?`))return;const result=await api('billing/email-test',{});toast(result.state==='sent'?'Test email accepted by your mail server.':result.error);});
  }
  async function servicesPage(){
    $('#content').innerHTML=heading('Services & prices','Save common services and prices to reuse on invoices and quotes.',bookkeeper()?'<button id="add-service" disabled>+ Add service</button>':'')+navigation('services');bindNavigation();
    await run(async()=>{await loadOwner();if(page!=='services')return;$('#content').insertAdjacentHTML('beforeend',WorkspaceUI.metrics([['Saved services',services.length,'Reusable on invoices and quotes','file'],['Quantity types',new Set(services.map(s=>s.quantity_type||'Units')).size,'Units, hours and other saved types','clock']])+WorkspaceUI.searchBar('service-search','Search services',services.length+' services')+`<section class="panel table-wrap"><table><thead><tr><th>Description</th><th>Quantity type</th><th class="right">Unit price (AUD)</th><th>GST</th>${bookkeeper()?'<th>Actions</th>':''}</tr></thead><tbody>${services.map(s=>`<tr><td class="service-description">${esc(s.description)}</td><td>${esc(s.quantity_type||'Units')}</td><td class="right">${money(s.unit_cents)}</td><td>${s.tax==='gst'?'10% GST':s.tax==='gst_free'?'GST-free':'No GST'}</td>${bookkeeper()?`<td><div class="table-actions"><button class="ghost edit-service" data-id="${s.id}">Edit</button><button class="ghost delete-service" data-id="${s.id}">Remove</button></div></td>`:''}</tr>`).join('')}</tbody></table>${services.length?'':'<div class="empty"><h2>No saved services yet</h2><p>Add a service and price, then choose it when preparing an invoice or quote.</p></div>'}</section><p class="footnote">Changes apply when you add the service to a document. Existing invoice and quote line items keep their saved descriptions and prices.</p>`);WorkspaceUI.filterTable('service-search','#content tbody tr');click('#add-service',()=>serviceForm());if($('#add-service'))$('#add-service').disabled=false;click('.edit-service',b=>serviceForm(services.find(s=>s.id===Number(b.dataset.id))));click('.delete-service',async b=>{const s=services.find(s=>s.id===Number(b.dataset.id));if(!confirm(`Remove saved service “${s.description}”? Existing invoices and quotes will be kept.`))return;await api(`billing/services/${s.id}`,{version:s.version},'DELETE');await servicesPage();toast('Service removed.');});});
  }
  async function serviceForm(service=null){
    const s=service||{};
    billingModal(service?'Edit service':'Add service',`<form id="service-form">${field('Service / item description','description','text',s.description||'','required maxlength="1000"')}<div class="grid2">${field('Unit price (AUD)','unit_price','number',s.unit_cents===undefined?'':(s.unit_cents/100).toFixed(2),'required min="0" max="10000000" step="0.01"')}${select('Quantity type','quantity_type',BillingWorkspace.units(s.quantity_type).map(v=>[v,v]),s.quantity_type||'Units')}${select('GST treatment','tax',[['none','No GST'],['gst','10% GST'],['gst_free','GST-free']],s.tax||'none')}</div><p class="footnote">This is a reusable line item. Updating it does not change existing invoices or quotes.</p><div class="modal-footer"><button type="submit">${service?'Save service':'Add service'}</button><button type="button" class="secondary" id="cancel-service">Cancel</button></div></form>`);
    click('#cancel-service',()=>$('#modal').close());
    formHandler('#service-form',async data=>{if(service)data.version=service.version;await api('billing/services'+(service?'/'+service.id:''),data,service?'PUT':'POST');$('#modal').close();await servicesPage();toast(service?'Service updated.':'Service saved.');});
  }
  async function timePage() {
    $('#content').innerHTML=heading('Billable time','Log your work, then turn billable entries into an invoice.','<button id="add-time" disabled>+ Log time</button>')+navigation('time');bindNavigation();
    await run(async()=>{await loadOwner();const entries=await api('billing/time');if(page!=='time')return;$('#content').insertAdjacentHTML('beforeend',WorkspaceUI.metrics([['Hours recorded',entries.reduce((n,e)=>n+Number(e.hours),0).toLocaleString('en-AU',{maximumFractionDigits:2})+' h','All saved time entries','clock'],['Unbilled time',entries.filter(e=>e.billable&&!e.document_id).reduce((n,e)=>n+Number(e.hours),0).toLocaleString('en-AU',{maximumFractionDigits:2})+' h','Available to invoice','file'],['Unbilled value',money(entries.filter(e=>e.billable&&!e.document_id).reduce((n,e)=>n+Math.round(Number(e.hours)*e.rate_cents),0)),'At saved hourly rates · Excluding GST','money']])+WorkspaceUI.searchBar('time-search','Search client or work description',entries.length+' entries')+`<section class="panel table-wrap time-register"><table><thead><tr><th></th><th>Date / client</th><th>Work</th><th>Hours</th><th>Hourly rate</th><th>Status</th><th></th></tr></thead><tbody>${entries.map(e=>`<tr><td>${e.billable&&!e.document_id?`<input type="checkbox" class="time-select" value="${e.id}" aria-label="Select ${esc(e.description)}">`:''}</td><td>${esc(dateAU(e.date))}<br><small>${esc(e.client_name)}</small></td><td>${esc(e.description)}</td><td>${esc(e.hours)}</td><td>${money(e.rate_cents)}</td><td>${e.document_id?`<button class="ghost time-document" data-id="${e.document_id}">${esc(e.document_number)} ↗</button>`:e.billable?'Unbilled':'Non-billable'}</td><td>${!e.document_id?`<button class="ghost delete-time" data-id="${e.id}">Delete</button>`:''}</td></tr>`).join('')}</tbody></table>${entries.length?'':'<div class="empty"><h2>No time logged yet</h2><p>Record a client, hours worked and your rate.</p></div>'}</section><div class="actions document-actions time-batch-actions"><button class="secondary" id="invoice-time">Create invoice from selected time</button></div><p class="footnote">Select entries for one client. Linked time cannot be billed again. Deleting or voiding the invoice releases those entries.</p>`);WorkspaceUI.filterTable('time-search','#content tbody tr',rows=>rows.filter(row=>row.hidden).forEach(row=>row.querySelectorAll('.time-select:checked').forEach(input=>{input.checked=false;})));click('#add-time',timeForm);$('#add-time').disabled=!bookkeeper();click('.time-document',b=>view(Number(b.dataset.id)));click('.delete-time',async b=>{if(confirm('Delete this unbilled time entry?')){await api(`billing/time/${b.dataset.id}`,{},'DELETE');timePage();}});click('#invoice-time',async()=>{const ids=[...document.querySelectorAll('.time-select:checked')].map(el=>Number(el.value));if(!ids.length)return toast('Select the time entries to invoice.');const r=await api('billing/time/invoice',{ids});await view(r.id);timePage();});});
  }
  async function timeForm() {
    if(!clients.some(c=>!c.archived))return clientForm();
    billingModal('Log time',`<form id="time-form">${select('Client','client_id',clients.filter(c=>!c.archived).map(c=>[c.id,c.name]))}${field('Date worked','date','date',today(),'required')}${area('description','Work description','',1000)}<div class="grid2">${field('Hours worked','hours','number','','required min="0.0001" max="10000" step="0.0001"')}${field('Hourly rate (AUD, excluding GST)','rate','number','','required min="0" step="0.01"')}</div>${check('billable','Billable to the client',true)}<button type="submit">Save time entry</button></form>`);
    formHandler('#time-form',async(data,form)=>{data.billable=form.elements.billable.checked;await api('billing/time',data);$('#modal').close();timePage();});
  }
  function schedule(d) {
    billingModal(`Repeat ${d.number}`,`<form id="schedule-form"><div class="notice">This creates recurring <strong>drafts</strong>. Review and send each invoice yourself. The current line items and terms are copied into the schedule.</div><div class="grid2">${select('Repeat every','interval',[['weekly','Week'],['fortnightly','Fortnight'],['monthly','Month'],['quarterly','Quarter'],['yearly','Year']],'monthly')}${field('First draft date','start_date','date',dueDate(today(),30),`required min="${today()}"`)}${field('End date (optional)','end_date','date')}${field('Payment terms (days)','terms','number',d.client.terms,'required min="0" max="365"')}</div>${owner()?check('reminders_enabled','Allow automatic reminders on generated invoices',d.reminders_enabled):''}<p class="footnote">Each generated draft keeps this preference and any custom reminder schedule and wording from this invoice. You can change each generated invoice individually.</p><button type="submit">Create recurring schedule</button></form>`);
    formHandler('#schedule-form',async(data,form)=>{if(owner())data.reminders_enabled=form.elements.reminders_enabled.checked;await api('billing/schedules',{...data,document_id:d.id});$('#modal').close();go('recurring');toast('Recurring draft schedule created.');});
  }
  async function recurringPage() {
    $('#content').innerHTML=heading('Recurring invoices','Recurring invoice drafts appear automatically while the container is running.','<button class="secondary" id="run-schedules" disabled>Generate due drafts now</button>')+navigation('recurring');bindNavigation();
    await run(async()=>{const items=await api('billing/schedules');if(page!=='recurring')return;$('#content').insertAdjacentHTML('beforeend',WorkspaceUI.metrics([['Active schedules',items.filter(s=>s.active).length,'Generate drafts on their saved dates','clock'],['Paused / complete',items.filter(s=>!s.active).length,'Retained for your records','file']])+`<div class="notice">Drafts are never emailed automatically. Create a schedule from an invoice’s <strong>Make recurring</strong> button. Missed dates are caught up when the container restarts.</div><div class="grid3">${items.map(s=>`<section class="card schedule-card"><span class="pill ${s.active?'business':''}">${s.active?'Active':'Paused / complete'}</span><h2>${esc(s.client_name)}</h2><p>${esc(s.interval)} · next draft ${esc(dateAU(s.next_date))}</p><p class="footnote">Payment terms ${s.terms} days${s.end_date?' · Ends '+esc(dateAU(s.end_date)):''}</p>${s.payment_details_differ_from_default?'<p class="notice payment-details-review">This schedule uses different payment instructions from your current default. Check generated drafts before issuing.</p>':''}${s.last_error?`<p class="error">${esc(s.last_error)}</p>`:''}<button class="secondary schedule-toggle" data-id="${s.id}" data-active="${s.active}" data-next="${esc(s.next_date)}">${s.active?'Pause':'Resume'}</button></section>`).join('')}</div>${items.length?'':'<div class="empty"><h2>Set up your first repeating invoice</h2><p>Open a saved invoice and choose Make recurring.</p></div>'}`);$('#run-schedules').disabled=false;click('#run-schedules',async()=>{const r=await api('billing/schedules/run',{});toast(`${r.created} draft invoice(s) created.`);recurringPage();});click('.schedule-toggle',async b=>{let next=b.dataset.next;if(b.dataset.active!=='1'&&next<today()){next=prompt('Next draft date (DD/MM/YYYY). Paused dates will be skipped.',dateAU(today()));if(!next)return;next=dateISO(next);}await api(`billing/schedules/${b.dataset.id}`,{active:b.dataset.active!=='1',next_date:next},'PUT');recurringPage();});});
  }
  async function incomePage() {
    const current=today(),start=(Number(current.slice(0,4))-(Number(current.slice(5,7))<7?1:0))+'-07-01';
    $('#content').innerHTML=heading('Business income','Invoice payments received, including deposits and partial payments.')+`<section class="card"><form id="income-form"><div class="grid2">${field('From','income-start','date',start,'required')}${field('To','income-end','date',current,'required')}</div><div class="actions"><button type="submit">Update report</button><a class="button-link secondary" id="income-csv" href="#">↓ Download CSV</a></div></form></section><div id="income-result"></div><p class="footnote">Based on recorded invoice payments, excluding reversed records. GST is allocated proportionally to each payment. This is an income report, not a BAS or a full profit-and-loss statement. ${bookkeeper()?'':'All workspace invoices are included.'}</p>`;
    const update=async()=>{const params=new URLSearchParams({start:dateValue($('#income-start')),end:dateValue($('#income-end'))});const r=await api('billing/report?'+params);if(page!=='income')return;$('#income-csv').href='/api/billing/report?'+params+'&format=csv';$('#income-result').innerHTML=`<div class="grid3 income-metrics"><section class="card feature"><div class="label">Payments received</div><div class="metric">${money(r.received_cents)}</div></section><section class="card"><div class="label">GST portion</div><div class="metric">${money(r.gst_cents)}</div></section><section class="card"><div class="label">Income excluding GST</div><div class="metric">${money(r.net_cents)}</div></section></div><section class="card income-chart"><h2>Income by client</h2>${Workspace.breakdown([...r.records.reduce((m,p)=>m.set(p.client,(m.get(p.client)||0)+p.net_cents),new Map())].map(([name,amount])=>({name,amount})))}</section><section class="panel table-wrap"><table><thead><tr><th>Date</th><th>Invoice</th><th>Client</th><th>Reference</th><th class="right">Received</th><th class="right">GST portion</th></tr></thead><tbody>${r.records.map(p=>`<tr><td>${esc(dateAU(p.date))}</td><td>${esc(p.invoice)}</td><td>${esc(p.client)}</td><td>${esc(p.reference)}</td><td class="right">${money(p.amount_cents)}</td><td class="right">${money(p.gst_cents)}</td></tr>`).join('')}</tbody></table>${r.records.length?'':'<div class="empty"><h2>No recorded payments in this period</h2></div>'}</section>`;};
    formHandler('#income-form',update);await run(update);
  }
  document.addEventListener('DOMContentLoaded',()=>$('#modal').addEventListener('close',()=>$('#modal').classList.remove('billing-dialog')));
  return {label,documents,edit,view,navigation,bindNavigation,businessDetails:businessForm,services:servicesPage,clients:clientsPage,settings:settingsPage,emailSettings,emailDelivery:emailForm,time:timePage,recurring:recurringPage,income:incomePage};
})();
