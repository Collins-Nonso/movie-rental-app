import {test,expect} from '@playwright/test';
const admin={id:'admin-1',firstName:'Admin',lastName:'Tester',email:'admin@example.test',role:'admin',isActive:true};
const customer={id:'customer-1',firstName:'Casey',lastName:'Morgan',email:'customer@example.test',role:'customer',isActive:true,phone:'+2348000000001'};
const invoice={_id:'invoice-1',invoiceNumber:'INV-001',user:customer,amountKobo:150000,currency:'NGN',status:'paid',transaction:'txn-1',rental:'rental-1',description:'Movie rental',issuedAt:'2026-12-20T12:00:00Z',paidAt:'2026-12-20T12:00:00Z'};
const txn={_id:'txn-1',reference:'WDR-001',user:customer,type:'withdrawal',provider:'OPay',amountKobo:10000,currency:'NGN',status:'successful',createdAt:'2026-12-20T12:00:00Z',description:'Wallet withdrawal',beneficiary:{accountNumber:'do-not-render'}};
async function mock(page,{failPatch=false,malformedDocument=false,pending=false,failLogout=false}={}){
  let current=null;const calls=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname.replace('/api/v1',''),method=req.method();
    const body=req.postData()&&req.headers()['content-type']?.includes('application/json')?req.postDataJSON():undefined;
    calls.push({path,method,body});
    const ok=data=>route.fulfill({json:{success:true,data}});
    const fail=(status,message)=>route.fulfill({status,json:{success:false,message}});
    if(path==='/auth/login'){current={...(body.email===admin.email?admin:customer)};return ok({accessToken:'access',refreshToken:'refresh',user:current});}
    if(path==='/auth/me')return current?ok(current):fail(401,'Session ended');
    if(path==='/users/me'&&method==='PATCH'){
      if(!current)return fail(401,'Session ended');
      if(failPatch)return fail(500,'Unavailable');
      current={...current,...body};return ok({firstName:current.firstName});
    }
    if(path==='/images/me/avatar'&&method==='PUT'){current={...current,avatarRevision:'12345678-1234-1234-1234-123456789abc'};return ok({revision:current.avatarRevision});}
    if(path==='/images/me/avatar'&&method==='GET')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jpL8AAAAASUVORK5CYII=','base64')});
    if(path==='/account/email/status')return ok({enabled:true});
    if(path==='/account/email/request')return ok({expiresAt:new Date(Date.now()+900000).toISOString()});
    if(path==='/account/email/verify'){current={...current,email:'verified@example.test'};return ok({email:current.email});}
    if(path==='/auth/logout'){current=null;return route.fulfill({json:{success:true}});}
    if(path==='/auth/logout-all'){
      if(failLogout)return fail(503,'Unavailable');
      current=null;return route.fulfill({json:{success:true,message:'All sessions revoked'}});
    }
    if(path==='/wallet/balance')return ok({balanceKobo:100000,currency:'NGN',status:'active'});
    if(path==='/movies'||path==='/rentals'||path==='/invoices')return ok([]);
    if(path==='/admin/dashboard')return ok({});
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    if(path.startsWith('/admin/')){
      if(current?.role!=='admin')return fail(403,'Forbidden');
      const r=path.includes('/invoices')?invoice:{...txn,status:pending?'pending':'successful'};
      if(path.endsWith('/invoices')||path.endsWith('/transactions'))return ok({items:[r],pagination:{total:1,totalPages:1}});
      if(path.endsWith('/invoice-1')||path.endsWith('/txn-1'))return ok(malformedDocument?{...r,amountKobo:null}:r);
    }
    return fail(404,'Not found');
  });
  return calls;
}
async function login(page,email=customer.email){
  await page.goto('/login');await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(email===admin.email?/\/admin\/dashboard$/:/\/customer$/);
}
async function account(page){await page.getByRole('link',{name:'My account',exact:true}).click();await expect(page.getByRole('button',{name:'Edit profile'})).toBeEnabled();}
async function document(page,kind='invoices'){
  await page.getByRole('link',{name:kind==='invoices'?'Invoices':'Transactions',exact:true}).click();
  await page.getByRole('button',{name:kind==='invoices'?'View INV-001':'View WDR-001'}).click();
  await page.getByRole('link',{name:kind==='invoices'?'Print / save invoice':'Print / save transaction'}).click();
  await expect(page).toHaveURL(/\/print$/);
}

test('customer edits only allowed profile fields and refreshes header identity',async({page})=>{
  const calls=await mock(page);await login(page);await account(page);
  await page.getByRole('button',{name:'Edit profile'}).click();
  await expect(page.getByLabel('Email address (read-only)')).toBeDisabled();
  await page.getByLabel('First name',{exact:true}).fill('Updated');
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('status').filter({hasText:'Profile updated successfully'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Open account'})).toContainText('Updated Morgan');
  expect(calls.filter(c=>c.path==='/users/me')).toEqual([{path:'/users/me',method:'PATCH',body:{firstName:'Updated'}}]);
});
test('invalid profile and canceled edit do not send PATCH',async({page})=>{
  const calls=await mock(page);await login(page);await account(page);
  await page.getByRole('button',{name:'Edit profile'}).click();
  await page.getByLabel('Phone number',{exact:true}).fill('abc');
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('alert')).toContainText('valid phone');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  expect(calls.filter(c=>c.path==='/users/me')).toHaveLength(0);
});
test('uncertain profile write is not replayed and requires refresh',async({page})=>{
  const calls=await mock(page,{failPatch:true});await login(page);await account(page);
  await page.getByRole('button',{name:'Edit profile'}).click();
  await page.getByLabel('First name',{exact:true}).fill('Updated');
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('alert')).toContainText('Refresh your profile');
  await expect(page.getByRole('button',{name:'Edit profile'})).toBeDisabled();
  expect(calls.filter(c=>c.path==='/users/me')).toHaveLength(1);
});
test('logout-all requires confirmation then clears session',async({page})=>{
  const calls=await mock(page);await login(page);await account(page);
  await page.getByRole('button',{name:'Sign out all devices'}).click();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  expect(calls.filter(c=>c.path==='/auth/logout-all')).toHaveLength(0);
  await page.getByRole('button',{name:'Sign out all devices'}).click();
  await page.getByRole('button',{name:'Confirm sign out all devices'}).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(calls.filter(c=>c.path==='/auth/logout-all')).toHaveLength(1);
});
test('admin invoice preview is printable and omits navigation in print media',async({page})=>{
  const calls=await mock(page);await login(page,admin.email);await document(page);
  await expect(page.getByRole('article',{name:'Rental invoice'})).toContainText('INV-001');
  await expect(page.getByRole('article')).toContainText('₦1,500.00');
  // The paper preview must remain light even in dark mode.
  if (await page.getByRole('button',{name:'Switch to dark mode'}).count()) {
    await page.getByRole('button',{name:'Switch to dark mode'}).click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('.print-document')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await page.evaluate(()=>{window.print=()=>{window.__printed=true;};});
  await page.getByRole('button',{name:'Print / Save as PDF'}).click();
  expect(await page.evaluate(()=>window.__printed)).toBe(true);
  await page.emulateMedia({media:'print'});
  await expect(page.locator('.print-document')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await expect(page.locator('.sidebar')).toBeHidden();
  await expect(page.locator('.print-controls').first()).toBeHidden();
  await expect(page.getByRole('article')).toBeVisible();
  expect(calls.filter(c=>c.path.startsWith('/admin/')&&c.method!=='GET')).toHaveLength(0);
});
test('pending wallet transaction prints a record, not proof of payment',async({page})=>{
  await mock(page,{pending:true});await login(page,admin.email);await document(page,'transactions');
  await expect(page.getByRole('article',{name:'Wallet transaction record'})).toContainText('not proof of payment');
  await expect(page.getByRole('article')).toContainText('does not independently confirm a bank payout');
  await expect(page.getByText('do-not-render')).toHaveCount(0);
});
test('invalid amount prevents print from a malformed server record',async({page})=>{
  await mock(page,{malformedDocument:true});await login(page,admin.email);await document(page);
  await expect(page.getByRole('alert')).toContainText('Cannot print');
  await expect(page.getByRole('button',{name:'Print / Save as PDF'})).toBeDisabled();
});
test('admin document routes protect against anonymous and customer access',async({page})=>{
  const calls=await mock(page);
  await page.goto('/admin/invoices/invoice-1/print');await expect(page).toHaveURL(/\/login$/);
  await login(page);
  // Navigate through the SPA without reloading its memory-only session.
  await page.evaluate(()=>{history.pushState({},'', '/admin/transactions/txn-1/print');window.dispatchEvent(new PopStateEvent('popstate'));});
  await expect(page).toHaveURL(/\/customer$/);
  expect(calls.filter(c=>c.path==='/admin/transactions/txn-1'||c.path==='/admin/invoices/invoice-1')).toHaveLength(0);
});
test('account and document layouts stay within a mobile viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await mock(page);await login(page,admin.email);
  await page.getByRole('button',{name:'Open navigation'}).click();
  await document(page);
  await expect(page.getByRole('article')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});

test('profile dropdown supports account settings, avatar upload and logout',async({page})=>{
  const calls=await mock(page);await login(page);
  await page.getByRole('button',{name:'Open account'}).click();
  await expect(page.getByRole('link',{name:'Account settings'})).toBeVisible();
  await page.getByRole('link',{name:'Account settings'}).click();
  await page.getByLabel('Choose profile photo').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from('mock PNG')});
  await page.getByRole('button',{name:'Upload photo'}).click();
  await expect(page.getByRole('status').filter({hasText:'Profile photo updated.'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Open account'}).locator('img')).toHaveCount(1);
  expect(calls.some(c=>c.path==='/images/me/avatar'&&c.method==='PUT')).toBeTruthy();
  await page.getByRole('button',{name:'Open account'}).click();
  await page.getByRole('button',{name:'Logout',exact:true}).click();
  await expect(page).toHaveURL(/\/login$/);
});
test('email change requires separate verification before updating account',async({page})=>{
  const calls=await mock(page);await login(page);await account(page);
  await page.getByRole('button',{name:'Change email',exact:true}).click();
  await page.getByLabel('New email address').fill('verified@example.test');
  await page.getByLabel('Current password').fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Send verification code'}).click();
  await expect(page.getByText(/Your current email has not changed/)).toBeVisible();
  await page.getByLabel('Verification code').fill('a'.repeat(32));
  await page.getByRole('button',{name:'Verify and change email'}).click();
  await expect(page.getByRole('status').filter({hasText:'Email address verified and updated.'})).toBeVisible();
  await expect(page.getByText('verified@example.test',{exact:true})).toBeVisible();
  expect(calls.some(c=>c.path==='/account/email/request'&&c.body.email==='verified@example.test')).toBeTruthy();
  expect(calls.some(c=>c.path==='/account/email/verify'&&c.body.code==='a'.repeat(32))).toBeTruthy();
});
