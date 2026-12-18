import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const admin={id:'admin-test',firstName:'Alex',lastName:'Morgan',email:'admin@example.test',role:'admin',isActive:true};
const customer={id:'cust-test',firstName:'Casey',lastName:'Morgan',email:'customer@example.test',role:'customer',isActive:true};
const period={from:'2026-11-19',to:'2026-12-18',timezone:'UTC'};
const amount=amountKobo=>({amountKobo,currency:'NGN'});
const payment={_id:'payment-document',reference:'DEP-TEST',provider:'OPay',environment:'sandbox',user:customer,wallet:'wallet-test',providerReference:'PROVIDER-TEST',status:'successful',providerStatus:'SUCCESS',amountKobo:100000,currency:'NGN',createdAt:'2026-12-15T10:00:00Z',transaction:'txn-test',settledAt:'2026-12-15T10:00:00Z'};
const payout={...payment,_id:'withdrawal-document',reference:'WDR-TEST',amountKobo:10000,beneficiary:{bankCode:'058',accountNumber:'should-not-render'},debitTransaction:'debit-test',reversalTransaction:null};
const rental={_id:'rental-test',user:customer,movie:{_id:'film-1',title:'Beyond the Horizon'},rentalPriceKobo:150000,currency:'NGN',rentalDurationHours:48,status:'expired',startDate:'2026-12-11T09:00:00Z',endDate:'2026-12-13T09:00:00Z',transaction:'txn-rent'};
const invoice={_id:'invoice-test',invoiceNumber:'INV-TEST',user:customer,rental:rental._id,transaction:'txn-rent',amountKobo:150000,currency:'NGN',status:'paid',issuedAt:'2026-12-11T09:00:00Z',paidAt:'2026-12-11T09:00:00Z'};
const audit={id:'audit-1',adminId:admin.id,action:'REPORT_EXPORTED',targetType:'Report',targetId:'report-1',reason:'CSV export: invoices',createdAt:'2026-12-18T10:00:00Z'};
const dashboard={customers:{total:1,active:1},movies:{total:1,published:1},rentals:{total:1,active:0},wallets:{totalBalanceKobo:500000},payments:{},revenue:{grossRentalCollectionsKobo:150000,rentalPaymentCount:1},recentCustomers:[],recentTransactions:[]};

async function mock(page,{environment='sandbox',verificationFails=false,csvFails=false,mismatch=false,reportFails=false}={}){
  let current=null,summaryReads=0;
  const requests=[];
  const records={payments:[{...payment,environment}],withdrawals:[payout],rentals:[rental],invoices:[invoice]};
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.replace('/api/v1',''),method=req.method(),body=req.postDataJSON(),params=Object.fromEntries(url.searchParams);
    requests.push({path,method,body,params});
    const ok=(data,status=200)=>route.fulfill({status,json:{success:true,data}});
    const fail=(status,message)=>route.fulfill({status,json:{success:false,message}});
    if(path==='/auth/login'){current=body.email===customer.email?customer:admin;return ok({accessToken:'mock-access',refreshToken:'mock-refresh',user:current});}
    if(path==='/auth/me')return ok(current);
    if(path==='/auth/logout')return ok({});
    if(path==='/wallet/balance')return ok({balanceKobo:500000,status:'active',currency:'NGN'});
    if(path==='/auth/refresh')return ok({accessToken:'mock-access-2',refreshToken:'mock-refresh-2'});
    if(current?.role!=='admin')return fail(403,'Administrator access required');
    if(path==='/admin/dashboard')return ok(dashboard);
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    const selectedPeriod={from:params.from??period.from,to:params.to??period.to,timezone:'UTC'};
    if(path==='/admin/reports/summary'){
      summaryReads++;
      if(reportFails&&summaryReads===1)return fail(500,'Server error');
      return ok({period:selectedPeriod,generatedAt:'2026-12-18T10:00:00Z',paymentEnvironment:'sandbox',withdrawalEnvironment:'sandbox',
        successfulTransactions:{walletDeposits:amount(600000),walletWithdrawals:amount(10000),grossRentalCharges:amount(150000),refundCredits:amount(0)},
        transactions:[{group:{type:'deposit',status:'successful'},count:2,...amount(600000)}],payments:[{group:'successful',count:1,...amount(100000)}],withdrawals:[{group:'successful',count:1,...amount(10000)}],rentals:[{group:'expired',count:1}],invoices:[{group:'paid',count:1,...amount(150000)}],walletBalances:[{group:'active',count:1,...amount(500000)}]});
    }
    if(path==='/admin/reports/daily')return ok({period:mismatch?{...selectedPeriod,to:'2026-12-19'}:selectedPeriod,items:[{date:'2026-12-11',type:'deposit',count:1,...amount(500000)},{date:'2026-12-11',type:'rental_payment',count:1,...amount(150000)}]});
    if(path==='/admin/reports/top-movies')return ok({period:selectedPeriod,items:[{movieId:'film-1',title:'Beyond the Horizon',rentalCount:1,grossCharges:amount(150000)}]});
    if(path.startsWith('/admin/reports/export/')){
      if(csvFails)return fail(401,'Access token has expired');
      return route.fulfill({status:200,contentType:'text/csv; charset=utf-8',body:'reference,amountKobo\nINV-TEST,150000\n'});
    }
    if(path==='/admin/audit-logs')return ok({period:selectedPeriod,items:[audit],pagination:{total:1,totalPages:1,page:1,limit:10}});
    const [_,scope,resource,identifier,action]=path.split('/');
    if(scope==='admin'&&records[resource]){
      const byId=r=>(['payments','withdrawals'].includes(resource)?r.reference:r._id)===identifier;
      if(action==='verify'&&method==='POST'){
        if(verificationFails)return fail(500,'Service temporarily unavailable');
        const r=records[resource].find(byId);
        if(!r)return fail(404,'Not found');
        return ok({previouslySettled:true,previousStatus:r.status,currentStatus:r.status,record:r});
      }
      if(identifier)return ok(records[resource].find(byId));
      const rows=records[resource].filter(r=>(!params.status||r.status===params.status)&&(!params.provider||r.provider===params.provider)&&(!params.search||String(r.reference??r.invoiceNumber).includes(params.search)));
      return ok({items:rows,pagination:{total:rows.length,totalPages:1}});
    }
    return fail(404,'Not found');
  });
  return requests;
}
async function signIn(page,email=admin.email){
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(email===admin.email?/\/admin\/dashboard$/:/\/customer$/);
}
const nav=(page,name)=>page.getByRole('link',{name,exact:true}).click();
const dialog=page=>page.getByRole('dialog');
async function verify(page,reason){
  await dialog(page).getByRole('button',{name:'Verify & reconcile'}).click();
  await dialog(page).getByLabel('Reason (required)').fill(reason);
  await dialog(page).getByRole('button',{name:'Verify & reconcile'}).click();
}

test('deposit reference search, status and OPay provider filters use the backend queries',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Payments');
  await page.getByLabel('Search payment reference').fill('DEP-TEST');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('successful');
  await page.getByRole('combobox',{name:'Provider',exact:true}).selectOption('OPay');
  await expect.poll(()=>req.some(r=>r.path==='/admin/payments'&&r.params.search==='DEP-TEST'&&r.params.status==='successful'&&r.params.provider==='OPay')).toBe(true);
  await page.getByRole('button',{name:'View DEP-TEST'}).click();
  await expect(dialog(page).getByText('PROVIDER-TEST')).toBeVisible();
  expect(req.some(r=>r.path==='/admin/payments/DEP-TEST')).toBe(true);
});

test('deposit verification requires reason and posts only to its reference endpoint',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Payments');
  await page.getByRole('button',{name:'View DEP-TEST'}).click();
  await dialog(page).getByRole('button',{name:'Verify & reconcile'}).click();
  await dialog(page).getByRole('button',{name:'Verify & reconcile'}).click();
  expect(req.filter(r=>r.path.endsWith('/verify'))).toHaveLength(0);
  await dialog(page).getByLabel('Reason (required)').fill('Review settled sandbox deposit');
  await dialog(page).getByRole('button',{name:'Verify & reconcile'}).click();
  await expect(dialog(page).getByText('Already settled',{exact:false})).toBeVisible();
  const verify=req.filter(r=>r.path.endsWith('/verify'));
  expect(verify).toHaveLength(1);
  expect(verify[0]).toMatchObject({path:'/admin/payments/DEP-TEST/verify',method:'POST',body:{reason:'Review settled sandbox deposit'}});
});

test('withdrawal detail and verification use withdrawal reference and omit sensitive beneficiary fields',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Payments');
  await page.getByRole('button',{name:'Withdrawals',exact:true}).click();
  await page.getByRole('button',{name:'View WDR-TEST'}).click();
  await expect(dialog(page).getByText('058')).toBeVisible();
  await expect(dialog(page).getByText('should-not-render')).toHaveCount(0);
  await verify(page,'Review sandbox payout');
  await expect(dialog(page).getByText('Already settled',{exact:false})).toBeVisible();
  expect(req.filter(r=>r.path.endsWith('/verify'))).toEqual([expect.objectContaining({path:'/admin/withdrawals/WDR-TEST/verify',body:{reason:'Review sandbox payout'}})]);
});

test('production records are read-only and sandbox verification failure does not retry',async({page})=>{
  const req=await mock(page,{environment:'production',verificationFails:true});await signIn(page);await nav(page,'Payments');
  await page.getByRole('button',{name:'View DEP-TEST'}).click();
  await expect(dialog(page).getByText('Verification is enabled only',{exact:false})).toBeVisible();
  await expect(dialog(page).getByRole('button',{name:'Verify & reconcile'})).toHaveCount(0);
  await dialog(page).getByRole('button',{name:'Close dialog'}).click();
  await page.getByRole('button',{name:'Withdrawals',exact:true}).click();
  await page.getByRole('button',{name:'View WDR-TEST'}).click();
  await verify(page,'Review failed request');
  await expect(dialog(page).getByRole('alert')).toContainText('Action not confirmed');
  expect(req.filter(r=>r.path.endsWith('/verify'))).toHaveLength(1);
});

test('rental and invoice management display linked records and remain read-only',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Rentals');
  await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('expired');
  await page.getByRole('button',{name:'View rental-test'}).click();
  await expect(dialog(page).getByText('Beyond the Horizon')).toBeVisible();
  await expect(dialog(page).getByText('txn-rent')).toBeVisible();
  await dialog(page).getByRole('button',{name:'Close dialog'}).click();
  await nav(page,'Invoices');
  await page.getByLabel('Search invoice number').fill('INV-TEST');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('paid');
  await page.getByRole('button',{name:'View INV-TEST'}).click();
  await expect(dialog(page).getByText('₦1,500.00')).toBeVisible();
  await expect(dialog(page).getByText('rental-test')).toBeVisible();
  expect(req.some(r=>r.path==='/admin/rentals'&&r.params.status==='expired')).toBe(true);
  expect(req.some(r=>r.path==='/admin/invoices'&&r.params.search==='INV-TEST'&&r.params.status==='paid')).toBe(true);
  expect(req.filter(r=>r.path.startsWith('/admin/')&&r.method!=='GET')).toHaveLength(0);
});

test('reports show distinct gross charges and wallet flows with server-selected UTC period',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Reports');
  await expect(page.getByRole('heading',{name:'Reports & analytics'})).toBeVisible();
  await expect(page.getByText('Not net profit',{exact:true})).toBeVisible();
  await expect(page.getByText('₦6,000.00',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('Beyond the Horizon',{exact:true})).toBeVisible();
  await expect(page.getByText('2026-11-19 – 2026-12-18 (UTC)')).toBeVisible();
  expect(req.some(r=>r.path==='/admin/reports/daily'&&r.params.from===period.from&&r.params.to===period.to)).toBe(true);
  expect(req.some(r=>r.path==='/admin/reports/top-movies'&&r.params.from===period.from)).toBe(true);
  if(process.env.SAVE_UI_SCREENSHOTS)await page.screenshot({path:'test-results/reports-desktop.png',fullPage:true});
});

test('report date validation blocks reversed dates and applies a single period',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Reports');
  await expect(page.getByText('Not net profit')).toBeVisible();
  await page.getByLabel('From (UTC)').fill('2026-12-18');
  await page.getByLabel('To (UTC)').fill('2026-12-01');
  await page.getByRole('button',{name:'Apply dates'}).click();
  await expect(page.getByRole('alert')).toContainText('start date must not');
  await page.getByLabel('From (UTC)').fill('2026-12-01');
  await page.getByLabel('To (UTC)').fill('2026-12-18');
  await page.getByRole('button',{name:'Apply dates'}).click();
  await expect(page.getByText('2026-12-01 – 2026-12-18 (UTC)')).toBeVisible();
  for(const endpoint of ['summary','daily','top-movies'])expect(req.some(r=>r.path==='/admin/reports/'+endpoint&&r.params.from==='2026-12-01'&&r.params.to==='2026-12-18')).toBe(true);
});

test('inconsistent period prevents misleading combined reports',async({page})=>{
  await mock(page,{mismatch:true});await signIn(page);await nav(page,'Reports');
  await expect(page.getByRole('alert')).toContainText('same period');
  await expect(page.getByRole('button',{name:'Download CSV'})).toHaveCount(0);
});

test('report error retries safely after an explicit click',async({page})=>{
  await mock(page,{reportFails:true});await signIn(page);await nav(page,'Reports');
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  await page.getByRole('button',{name:'Retry'}).click();
  await expect(page.getByText('Not net profit')).toBeVisible();
});

test('authenticated CSV export uses displayed period and server bytes',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Reports');
  await page.getByRole('combobox',{name:'Report resource'}).selectOption('invoices');
  const event=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download CSV'}).click();
  const download=await event;
  expect(download.suggestedFilename()).toBe('movie-rental-invoices-2026-11-19-2026-12-18.csv');
  expect(await readFile(await download.path(),'utf8')).toBe('reference,amountKobo\nINV-TEST,150000\n');
  expect(req.filter(r=>r.path.includes('/reports/export/'))).toEqual([expect.objectContaining({path:'/admin/reports/export/invoices',params:{from:period.from,to:period.to}})]);
});

test('CSV 401 displays error and does not replay the audited export',async({page})=>{
  const req=await mock(page,{csvFails:true});await signIn(page);await nav(page,'Reports');
  await page.getByRole('button',{name:'Download CSV'}).click();
  await expect(page.getByRole('alert')).toContainText('Session expired');
  expect(req.filter(r=>r.path.includes('/reports/export/'))).toHaveLength(1);
  expect(req.filter(r=>r.path==='/auth/refresh')).toHaveLength(0);
});

test('audit log lists safe fields and filters report export actions',async({page})=>{
  const req=await mock(page);await signIn(page);await nav(page,'Audit logs');
  await page.getByRole('combobox',{name:'Action',exact:true}).selectOption('REPORT_EXPORTED');
  await expect(page.getByText('CSV export: invoices')).toBeVisible();
  expect(req.some(r=>r.path==='/admin/audit-logs'&&r.params.action==='REPORT_EXPORTED'&&r.params.page==='1')).toBe(true);
});

test('anonymous and customer users cannot access new administrator pages',async({page})=>{
  const req=await mock(page);
  for(const route of ['payments','rentals','invoices','reports','audit-logs']){
    await page.goto('/admin/'+route);await expect(page).toHaveURL(/\/login$/);
  }
  await signIn(page,customer.email);
  for(const route of ['payments','rentals','invoices','reports','audit-logs']){
    await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},'/admin/'+route);
    await expect(page).toHaveURL(/\/customer$/);
  }
  expect(req.filter(r=>r.path.startsWith('/admin/'))).toHaveLength(0);
});

test('mobile navigation and all new screens stay inside the viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await mock(page);await signIn(page);
  for(const [link,heading] of [['Payments','Payment & reconciliation'],['Rentals','Rental management'],['Invoices','Invoice management'],['Reports','Reports & analytics'],['Audit logs','Audit logs']]){
    await page.getByRole('button',{name:'Open navigation'}).click();await nav(page,link);
    await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
    await expect(page.getByRole('complementary',{name:'Admin navigation'})).toBeHidden();
    if(link==='Reports')await expect(page.getByText('Not net profit')).toBeVisible();
    else await expect(page.getByRole('table')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  if(process.env.SAVE_UI_SCREENSHOTS)await page.screenshot({path:'test-results/audit-mobile.png',fullPage:true});
});
