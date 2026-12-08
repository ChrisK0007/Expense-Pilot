const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs');
const url=process.env.APP_URL||'http://127.0.0.1:8793',output=process.env.UI_OUTPUT||'/tmp/expense-pilot-ui';
const originalPassword='Browser-test-password-123';
function totp(secret){let bits='';for(const c of secret)bits+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0');const key=Buffer.from((bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2))),counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=crypto.createHmac('sha1',key).update(counter).digest(),offset=h[19]&15;return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');}
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true}),context=await browser.newContext(),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const post=async(ctx,path,data,method='POST')=>{const s=await(await ctx.request.get(url+'/api/session')).json(),r=await ctx.request.fetch(url+'/api/'+path,{method,data,headers:{'X-CSRF-Token':s.csrf}});assert.equal(r.status(),200,await r.text());return r.json();};
  const captured=async()=> (await(await context.request.get(url+'/test/invitations')).json());
  async function resetLink(email){
   const prefix=url+'/#/reset-password?token=';
   for(let attempt=0;attempt<50;attempt++){
    const link=((await captured())[email]||'').split('\n').find(line=>line.startsWith(prefix));
    if(link)return link;
    await page.waitForTimeout(100);
   }
   throw Error('Reset email did not arrive for the test account');
  }
  const saveExpense=async()=>{
   const previousTable=await page.locator('#expense-table').elementHandle();
   const saved=page.waitForResponse(r=>/\/api\/expenses(?:\/\d+)?$/.test(r.url())&&['POST','PUT'].includes(r.request().method()));
   await page.getByRole('button',{name:'Save expense',exact:true}).click();
   const response=await saved;assert.equal(response.status(),200,await response.text());
   await previousTable.waitForElementState('hidden');await page.locator('#modal').waitFor({state:'hidden'});
   await page.getByText('Expense saved',{exact:true}).waitFor();
  };
  const newPassword='Recovered-'+engine.name()+'-password-123';
  let changed=false;
  try{
   for(let n=0;n<30;n++){try{if((await context.request.get(url+'/api/server-info')).ok())break;}catch(e){if(n===29)throw e;}await new Promise(r=>setTimeout(r,500));}
   const fresh=(await(await context.request.get(url+'/api/server-info')).json()).setup;
   if(fresh)await post(context,'setup',{token:'browser-test-setup-token-123456789',name:'Recovery owner',email:'owner@example.test',password:originalPassword});
   await post(context,'login',{email:'owner@example.test',password:originalPassword});
   await post(context,'security/invitations',{login_url:url},'PUT');
   await page.goto(url+'/#/settings');if(fresh)await page.getByRole('button',{name:'Finish later',exact:true}).click();
   await page.locator('[data-settings-jump=security]').click();
   if(!(await(await context.request.get(url+'/api/security/email')).json()).verified){
    await page.locator('#verify-email').click();await page.locator('#verification_password').fill(originalPassword);await page.getByRole('button',{name:'Send verification code',exact:true}).click();await page.locator('#verification_code').waitFor();
    const code=/code is: ([0-9]{8})/.exec((await captured())['owner@example.test'])[1];await page.locator('#verification_code').fill(code);await page.getByRole('button',{name:'Verify email',exact:true}).click();await page.getByText('Email address verified.',{exact:true}).waitFor();
   }
   const setup=await post(context,'security/2fa/setup',{password:originalPassword});
   const ownerMfa=await post(context,'security/2fa/confirm',{code:totp(setup.secret)});
   const other=await browser.newContext();await post(other,'login',{email:'owner@example.test',password:originalPassword});
   await post(other,'login/2fa',{code:ownerMfa.recovery_codes[0]});
   await page.reload();
   await page.locator('[data-settings-jump=security]').click();
   await page.locator('#signout').click();await page.getByRole('button',{name:'Forgot password?',exact:true}).click();await page.getByLabel('Account email address',{exact:true}).fill('owner@example.test');await page.getByRole('button',{name:'Send reset link',exact:true}).click();await page.locator('#modal').waitFor({state:'hidden'});
   const link=await resetLink('owner@example.test');
   await page.goto(link);await page.getByRole('heading',{name:'Reset your password',exact:true}).waitFor();assert.equal(new URL(page.url()).hash,'');
   await page.locator('#reset_password').fill(newPassword);await page.locator('#reset_confirm').fill(newPassword);assert.equal(await page.locator('#reset_factor').evaluate(el=>el.validity.valueMissing),true);await page.locator('#reset_factor').fill(ownerMfa.recovery_codes[1]);await page.getByRole('button',{name:'Reset password',exact:true}).click();await page.getByLabel('Email address',{exact:true}).waitFor();changed=true;
   assert.equal((await(await other.request.get(url+'/api/session')).json()).user,null);await other.close();
   await page.getByLabel('Email address',{exact:true}).fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill(newPassword);await page.getByRole('button',{name:'Sign in',exact:false}).click();await page.locator('#code').fill(ownerMfa.recovery_codes[2]);await page.getByRole('button',{name:'Verify and sign in',exact:true}).click();await page.locator('[data-page=dashboard]').waitFor();
   const agentEmail='recovery-'+engine.name()+'@example.test';await post(context,'users',{name:'Recovery '+engine.name(),email:agentEmail,role:'tax_agent',permission:'read_only'});
   const temporary=(await captured())[agentEmail].split('Temporary password: ')[1].split('\n')[0],agent=await browser.newContext(),agentPassword='Agent-browser-password-123';
   await post(agent,'login',{email:agentEmail,password:temporary});await post(agent,'password',{current:temporary,password:agentPassword});await post(agent,'login',{email:agentEmail,password:agentPassword});
   await post(agent,'security/email/send',{password:agentPassword});await post(agent,'security/email/confirm',{code:/code is: ([0-9]{8})/.exec((await captured())[agentEmail])[1]});
   const mfa=await post(agent,'security/2fa/setup',{password:agentPassword}),enabled=await post(agent,'security/2fa/confirm',{code:totp(mfa.secret)});
   await page.goto(url+'/#/settings/tax-agent-access');await page.reload();const row=page.locator('tr').filter({hasText:agentEmail});await row.getByRole('button',{name:'Send password reset',exact:true}).click();await page.locator('#reauth_password').fill(newPassword);await page.locator('#reauth_factor').fill(ownerMfa.recovery_codes[3]);await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.locator('#modal').waitFor({state:'hidden'});
   const agentLink=await resetLink(agentEmail);
   const agentPage=await agent.newPage();agentPage.on('pageerror',e=>errors.push(e.message));await agentPage.goto(agentLink);await agentPage.locator('#reset_password').fill('Recovered-agent-password-123');await agentPage.locator('#reset_confirm').fill('Recovered-agent-password-123');await agentPage.locator('#reset_factor').fill('incorrect');await agentPage.getByRole('button',{name:'Reset password',exact:true}).click();await agentPage.locator('#reset-password-form .error').waitFor();
   await agentPage.locator('#reset_factor').fill(enabled.recovery_codes[0]);await agentPage.getByRole('button',{name:'Reset password',exact:true}).click();await agentPage.getByLabel('Email address',{exact:true}).waitFor();
   await agentPage.getByLabel('Email address',{exact:true}).fill(agentEmail);await agentPage.getByLabel('Password',{exact:true}).fill('Recovered-agent-password-123');await agentPage.getByRole('button',{name:'Sign in',exact:false}).click();await agentPage.getByRole('heading',{name:'Verify your sign-in',exact:true}).waitFor();await agentPage.locator('#code').fill(enabled.recovery_codes[1]);await agentPage.getByRole('button',{name:'Verify and sign in',exact:true}).click();await agentPage.getByText('The owner has not shared any financial years yet.',{exact:false}).waitFor();await agent.close();
   await post(context,'security/2fa/disable',{password:newPassword,code:ownerMfa.recovery_codes[4]});
   await page.goto(url+'/#/settings');await page.reload();await page.locator('[data-settings-jump=security]').click();await page.locator('#intrusion_mode').selectOption('block');await page.getByRole('button',{name:'Save protection mode',exact:true}).click();await page.locator('#reauth_password').fill(newPassword);await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByText('Intrusion protection updated.',{exact:true}).waitFor();
   const visitor=await browser.newContext();for(let n=0;n<5;n++)assert.equal((await visitor.request.get(url+'/.env')).status(),404);assert.equal((await visitor.request.get(url+'/api/expenses')).status(),429);assert.equal((await visitor.request.get(url+'/api/session')).status(),200);
   await page.getByRole('button',{name:'Refresh events',exact:true}).click();await page.getByRole('button',{name:'Unblock',exact:true}).click();await page.locator('#reauth_password').fill(newPassword);await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByText('Source unblocked.',{exact:true}).waitFor();assert.equal((await visitor.request.get(url+'/api/expenses')).status(),401);await visitor.close();
   await post(context,'security/intrusion',{mode:'monitor',password:newPassword},'PUT');
   const vehicle=await post(context,'vehicles',{name:'Fuel source '+engine.name()});await post(context,'vehicles/'+vehicle.id+'/odometer',{recorded_at:Math.floor(Date.now()/1000)-86400,reading:'1000'});
   await page.goto(url+'/#/expenses');await page.reload();await page.getByRole('button',{name:'Add expense',exact:false}).first().click();const merchant='Source fuel '+engine.name();await page.getByLabel('Merchant / payee').fill(merchant);await page.getByLabel('Amount paid (AUD)').fill('60');await page.getByLabel('Category',{exact:true}).selectOption('Vehicle expenses');await page.getByLabel('Vehicle (optional)',{exact:true}).selectOption(String(vehicle.id));await page.locator('[name=is_fuel]').check();await page.waitForFunction(()=>document.querySelector('#fuel_source')?.value==='estimated');assert.equal(await page.locator('#fuel_km').inputValue(),'1000');await page.locator('#fuel_litres').fill('30');await page.locator('#fuel_tank').selectOption('full');await saveExpense();
   const csv=async()=> (await context.request.get(url+'/api/vehicles/'+vehicle.id+'/running-costs.csv')).text();assert.ok((await csv()).split('\n').some(line=>line.includes(merchant)&&line.trim().endsWith(',estimated')));
   await page.getByRole('button',{name:'Edit '+merchant,exact:true}).click();assert.equal(await page.locator('#fuel_source').inputValue(),'estimated');await saveExpense();await page.getByRole('button',{name:'Edit '+merchant,exact:true}).click();assert.equal(await page.locator('#fuel_source').inputValue(),'estimated');await page.locator('#fuel_km').fill('1001');assert.equal(await page.locator('#fuel_source').inputValue(),'unknown');await page.locator('#fuel_source').selectOption('dashboard');await saveExpense();assert.ok((await csv()).split('\n').some(line=>line.includes(merchant)&&line.trim().endsWith(',dashboard')));
   await page.getByRole('button',{name:'Edit '+merchant,exact:true}).click();await page.locator('#fuel_km').fill('');assert.equal(await page.locator('#fuel_source').inputValue(),'unknown');await saveExpense();assert.ok((await csv()).split('\n').some(line=>line.includes(merchant)&&line.trim().endsWith(',unknown')));
   await page.getByRole('button',{name:'Edit '+merchant,exact:true}).click();assert.equal(await page.locator('#fuel_source').inputValue(),'unknown');assert.equal(await page.locator('#fuel_km').inputValue(),'');await saveExpense();
   await page.goto(url+'/#/vehicles/details');await page.locator('.card').filter({has:page.getByRole('heading',{name:'Fuel source '+engine.name(),exact:true})}).getByRole('button',{name:'Running costs',exact:true}).click();await page.locator('#modal').getByText('Unknown / not confirmed',{exact:true}).waitFor();
   await page.screenshot({path:output+'/beta13-recovery-fuel-'+engine.name()+'.png',fullPage:true});assert.deepEqual(errors,[]);
   console.log('PASS '+engine.name()+': forgot-password entry, owner agent reset, retained MFA, revoked sessions, intrusion dashboard/unblock and fuel source save/reopen/report/CSV.');
  }catch(error){await page.screenshot({path:output+'/beta13-recovery-failure-'+engine.name()+'.png',fullPage:true});throw error;}
  finally{try{if(changed){await post(context,'login',{email:'owner@example.test',password:newPassword});await post(context,'security/intrusion',{mode:'monitor',password:newPassword},'PUT');await post(context,'password',{current:newPassword,password:originalPassword});}}finally{await browser.close();}}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
