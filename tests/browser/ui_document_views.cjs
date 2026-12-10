// Synthetic mail capture only; exercises the actual composer and recipient page.
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const url=process.env.APP_URL||'http://127.0.0.1:8792',output=process.env.UI_OUTPUT||'/tmp/expense-pilot-ui';
(async()=>{
 for(const [name,type] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await type.launch(),context=await browser.newContext(),page=await context.newPage();
  const recipient=await browser.newContext(),viewer=await recipient.newPage();context.setDefaultTimeout(25000);recipient.setDefaultTimeout(25000);
  const post=async(path,data,method='POST')=>{const session=await(await context.request.get(url+'/api/session')).json();const r=await context.request.fetch(url+'/api/'+path,{method,data,headers:{'X-CSRF-Token':session.csrf}});assert.equal(r.status(),200,await r.text());return r.json();};
  try{
   await post('login',{email:'owner@example.test',password:'Browser-test-password-123'});
   await post('security/invitations',{login_url:'https://expenses.example.test'},'PUT');
   const client=await post('billing/clients',{name:'View reference '+name,email:'view@example.test'});
   const doc=await post('billing/documents',{kind:'invoice',client_id:client.id,issue_date:'2026-11-01',due_date:'2026-11-15',tax_mode:'none',lines:[{description:'Synthetic document view',quantity:1,unit_price:80,tax:'none'}]});
   await page.goto(url+'/#/invoices');await page.waitForFunction(()=>typeof Billing!=='undefined');
   await page.evaluate(id=>Billing.view(id),doc.id);
   await page.getByRole('button',{name:'Issue & email',exact:true}).click();
   const option=page.getByLabel('Notify me of the first interactive online view',{exact:true});await option.waitFor();assert.equal(await option.isChecked(),false);await option.check();
   const sent=page.waitForResponse(r=>r.url().endsWith('/send')&&r.request().method()==='POST');await page.getByRole('button',{name:'Send email',exact:true}).click();assert.equal((await sent).status(),200);
   const messages=await(await context.request.get(url+'/test/client-emails')).json();
   const link=messages.at(-1).message.match(/https:\/\/expenses\.example\.test(\/document\/[\w-]{43})/)[1];
   const detail=async()=>await(await context.request.get(url+'/api/billing/documents/'+doc.id)).json();
   await context.request.get(url+link);await recipient.request.get(url+link,{headers:{'Sec-Purpose':'prefetch'}});await recipient.request.head(url+link);
   assert.equal((await detail()).online_view.first_view_at,null);
   await viewer.bringToFront();await viewer.goto(url+link);await viewer.getByText('Synthetic document view',{exact:true}).waitFor();
   assert.equal((await detail()).online_view.first_view_at,null);
   const seen=viewer.waitForResponse(r=>r.url().endsWith('/view')&&r.request().method()==='POST');
   await viewer.locator('h1').click();assert.equal((await seen).status(),204);
   const first=(await detail()).online_view.first_view_at;assert.ok(first);
   await viewer.reload();await viewer.locator('h1').click();assert.equal((await detail()).online_view.first_view_at,first);
   const pdf=await recipient.request.get(url+link+'/pdf');assert.equal(pdf.status(),200);assert.match(pdf.headers()['content-type'],/application\/pdf/);
   fs.mkdirSync(output,{recursive:true});await viewer.screenshot({path:output+'/document-view-'+name+'.png',fullPage:true});
   await page.evaluate(id=>Billing.view(id),doc.id);await page.getByRole('button',{name:'Disable online view link',exact:true}).waitFor();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Disable online view link',exact:true}).click();
   await page.getByText('Online link disabled.',{exact:true}).waitFor();assert.equal((await recipient.request.get(url+link)).status(),404);
   console.log('PASS '+name+': composer opt-in, untracked owner/prefetch/HEAD, first interactive recipient view, dedup, PDF and owner revocation.');
  }finally{await recipient.close();await context.close();await browser.close();}
 }
})().catch(e=>{console.error(e);process.exit(1);});
