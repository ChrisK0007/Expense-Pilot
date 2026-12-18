// Beta billing controls: all mail delivery is simulated by browser_server.py.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {navigate}=require('./ui_navigation.cjs');
const url=process.env.APP_URL||'http://127.0.0.1:8788',output=process.env.UI_OUTPUT||'/tmp/expense-pilot-ui';
async function main(){
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(url);await page.getByLabel('Email address').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser-test-password-123');await page.getByRole('button',{name:'Sign in',exact:false}).click();await page.locator('[data-page=dashboard]').waitFor();
  await navigate(page,'services');await page.getByRole('button',{name:'+ Add service',exact:true}).click();
  await page.getByLabel('Service / item description',{exact:true}).fill('Custom billing flight test');await page.getByLabel('Unit price (AUD)',{exact:true}).fill('250');await page.getByRole('button',{name:'Add service',exact:true}).click();
  const serviceRow=page.locator('#content tbody tr').filter({hasText:'Custom billing flight test'});await serviceRow.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('Unit price (AUD)',{exact:true}).fill('275');await page.getByLabel('GST treatment',{exact:true}).selectOption('gst_free');await page.getByRole('button',{name:'Save service',exact:true}).click();await page.getByText('Service updated.',{exact:true}).waitFor();assert.match(await serviceRow.innerText(),/275\.00/);await page.screenshot({path:output+'/billing-controls-services.png',fullPage:true});
  const session=await (await page.request.get(url+'/api/session')).json(),headers={'X-CSRF-Token':session.csrf};
  const clients=await (await page.request.get(url+'/api/billing/clients')).json(),client=clients.find(c=>!c.archived&&c.email);assert.ok(client);
  const services=await (await page.request.get(url+'/api/billing/services')).json(),service=services.find(s=>s.description==='Custom billing flight test');
  await navigate(page,'invoices');await page.getByRole('button',{name:'New invoice',exact:false}).click();assert.equal(await page.getByLabel('Client',{exact:true}).inputValue(),'');await page.getByLabel('Client',{exact:true}).selectOption(String(client.id));await page.getByLabel('Invoice number (optional)',{exact:true}).fill('BETA-CONTROL-42');await page.getByLabel('Add a saved service',{exact:true}).selectOption(String(service.id));await page.getByRole('button',{name:'Remove line',exact:true}).first().click();assert.equal(await page.getByLabel('Unit price',{exact:true}).inputValue(),'275.00');await page.locator('#editor-preview-content img').waitFor();
  const originalPageCount=page.context().pages().length;
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  const savedPreview=page.getByRole('img',{name:'Saved invoice PDF preview, first page'});
  await savedPreview.waitFor();
  const draft=(await (await page.request.get(url+'/api/billing/documents')).json()).find(d=>d.number==='INV-BETA-CONTROL-42');
  assert.equal(draft?.state,'draft');
  assert.equal((await page.request.get(url+`/api/billing/documents/${draft.id}/pdf-preview?version=${draft.version+1}`)).status(),409);
  await page.locator('#modal').getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Reference / purchase order',{exact:true}).fill('Edited draft from preview');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();
  await savedPreview.waitFor();
  const editedDocs=await (await page.request.get(url+'/api/billing/documents')).json();
  assert.deepEqual(editedDocs.filter(d=>d.number==='INV-BETA-CONTROL-42').map(d=>[d.id,d.state,d.reference]),[[draft.id,'draft','Edited draft from preview']]);
  assert.equal(page.context().pages().length,originalPageCount);
  page.once('dialog',d=>d.accept());await page.locator('#modal').getByRole('button',{name:'Issue without email',exact:true}).click();await page.getByRole('button',{name:'Send reminder',exact:true}).waitFor();await savedPreview.waitFor();
  assert.equal(page.context().pages().length,originalPageCount);
  const issued=await (await page.request.get(url+`/api/billing/documents/${draft.id}`)).json();
  assert.equal(issued.state,'issued');assert.deepEqual(issued.emails,[]);
  await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('Invoice number',{exact:true}).fill('BETA-CONTROL-43');await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByRole('heading',{name:'INV-BETA-CONTROL-43',exact:true}).waitFor();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reissue invoice',exact:true}).click();await page.getByRole('button',{name:'Send reminder',exact:true}).waitFor();
  await page.getByRole('button',{name:'Reminder options',exact:true}).click();await page.locator('#invoice-custom-schedule').check();await page.locator('#ir-before-enabled').uncheck();await page.locator('#ir-on-due').uncheck();await page.locator('#ir-after-enabled').check();
  while(await page.locator('#ir-overdue-days input').count()>1)await page.locator('#ir-overdue-days button').last().click();await page.locator('#ir-overdue-days input').fill('5');
  for(const [key,title] of [['reminder_overdue','Overdue email'],['reminder_manual','Manual reminder email']]){
   await page.getByText(title,{exact:true}).click();await page.locator('#custom-'+key).check();await page.locator('#'+key+'-subject').fill('Follow up {number}');await page.locator('#'+key+'-body').fill('Hello {client}, please arrange payment of {balance}. Thank you.');
  }
  await page.locator('#fields-reminder_overdue summary').click();assert.equal(await page.locator('#preview-reminder_overdue-subject').innerText(),'Follow up INV-BETA-CONTROL-43');await page.screenshot({path:output+'/billing-controls-reminders-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+'/billing-controls-reminders-mobile.png',fullPage:true});await page.getByRole('button',{name:'Save invoice reminders',exact:true}).click();await page.getByText('Invoice reminders saved.',{exact:true}).waitFor();
  let docs=await (await page.request.get(url+'/api/billing/documents')).json(),doc=docs.find(d=>d.number==='INV-BETA-CONTROL-43');assert.ok(doc);
  const options=await (await page.request.get(url+`/api/billing/documents/${doc.id}/reminders`)).json();assert.deepEqual(options.options.schedule,{before_days:0,on_due_date:false,after_days:[5]});assert.equal(options.options.templates.reminder_manual.subject,'Follow up {number}');
  await page.getByRole('button',{name:'Reminder options',exact:true}).click();assert.equal(await page.locator('#invoice-custom-schedule').isChecked(),true);assert.equal(await page.locator('#reminder_manual-subject').inputValue(),'Follow up {number}');await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Send reminder',exact:true}).click();assert.equal(await page.getByLabel('Subject',{exact:true}).inputValue(),'Follow up INV-BETA-CONTROL-43');
  assert.equal(await page.locator('[data-preview=subject]').textContent(),'Follow up INV-BETA-CONTROL-43');
  await page.getByLabel('Message',{exact:true}).fill('Updated reminder body.');
  assert.equal(await page.locator('[data-preview=body]').textContent(),'Updated reminder body.');
  await page.locator('#email-pdf-preview img').waitFor();await page.locator('#close-modal').click();await page.setViewportSize({width:1440,height:1050});
  await page.locator('#billing-table tbody tr').filter({hasText:'BETA-CONTROL-43'}).getByRole('button',{name:'Open ↗',exact:true}).click();page.once('dialog',d=>{assert.match(d.message(),/stay in the sequence history/);d.accept();});await page.getByRole('button',{name:'Delete invoice',exact:true}).click();await page.getByText('Invoice deleted.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'New invoice',exact:false}).click();await page.getByLabel('Client',{exact:true}).selectOption(String(client.id));await page.getByLabel('Line description',{exact:true}).fill('Sequential number verification');await page.getByLabel('Unit price',{exact:true}).fill('10');await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.locator('#modal-heading').waitFor();assert.match(await page.locator('#modal-heading').textContent(),/^INV-\d+$/);await page.screenshot({path:output+'/billing-controls-invoice.png',fullPage:true});await page.locator('#close-modal').click();
  const nav=page.getByRole('navigation',{name:'Billing pages',exact:true});
  for(const [name,key] of [['Quotes','quotes'],['Clients','clients'],['Recurring invoices','recurring'],['Services & prices','services'],['Billable time','time'],['Invoices','invoices']]){await nav.getByRole('button',{name,exact:true}).click();await page.locator(`[data-billing-page=${key}][aria-current=page]`).waitFor();}
  await navigate(page,'settings');await page.locator('[data-settings-jump=email]').click();await page.getByRole('button',{name:'Automatic invoice reminders',exact:false}).waitFor();await page.screenshot({path:output+'/billing-controls-settings-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+'/billing-controls-settings-mobile.png',fullPage:true});
  assert.deepEqual(errors,[]);console.log('Billing controls passed: saved service edits, prefixed and sequential invoice numbers, invoice reminder wording and schedule, shared navigation, desktop and mobile layout.');
 }catch(e){await page.screenshot({path:output+'/billing-controls-failure.png',fullPage:true});throw e;}finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
