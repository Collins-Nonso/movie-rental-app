import { test, expect } from '@playwright/test';

const admin = { id: 'mock-admin', firstName: 'Alex', lastName: 'Morgan', email: 'admin@example.test', role: 'admin', isActive: true, createdAt: '2026-01-01T00:00:00.000Z' };
const customer = { ...admin, id:'mock-customer', firstName:'Casey', email:'customer@example.test', role:'customer', wallet:'wallet-test' };
const summary = {
  generatedAt: '2026-12-18T09:00:00.000Z', environment:'sandbox', currency:'NGN',
  customers: { total: 124, active: 120, suspended:4 }, movies:{ total:42,published:36 },
  rentals:{ total:86,active:18,expired:68 }, wallets:{ total:124,totalBalanceKobo:440000 },
  payments: {
    successfulDeposits:{ count:8,totalKobo:600000 },
    successfulWithdrawals:{ count:2,totalKobo:10000 },
    pendingDeposits:{ count:1,totalKobo:10000 },
    pendingWithdrawals:{ count:0,totalKobo:0 },
  },
  revenue:{ grossRentalCollectionsKobo:1500000,rentalPaymentCount:15 },
  invoices:{ paid:{ count:15,totalKobo:1500000 }},
  recentCustomers: [{ _id:'customer-1', firstName:'Casey', lastName:'Morgan',email:'casey@example.test',isActive:true,createdAt:'2026-12-10T12:00:00.000Z' }],
  recentTransactions: [
    { _id:'tx-1', user:{firstName:'Casey',lastName:'Morgan'},reference:'DEP-TEST-1',type:'deposit',amountKobo:100000,currency:'NGN',status:'successful',provider:'OPay',createdAt:'2026-12-15T09:00:00.000Z' },
    { _id:'tx-2', user:{firstName:'Casey',lastName:'Morgan'},reference:'RENT-TEST-2',type:'rental_payment',amountKobo:150000,currency:'NGN',status:'successful',provider:'internal',createdAt:'2026-12-15T09:00:00.000Z' },
  ],
};
const growth = Array.from({length:12},(_,i)=>({ month:`2026-${String(i+1).padStart(2,'0')}`, label:`${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i]} 2026`, registrations:[3,5,8,6,12,11,13,9,16,15,20,26][i] }));

async function mockApi(page, { expire = false, refreshFails = false } = {}) {
  let current = null;
  let refreshes = 0;
  let registrations = [];
  let logouts = 0;
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1','');
    const headers = request.headers();
    const ok = data => route.fulfill({ json:{ success:true, data } });
    const fail = (status,message) => route.fulfill({ status, json:{ success:false,message } });
    if (path === '/auth/login') {
      const body = request.postDataJSON();
      if (body.password !== 'DevelopmentTest123!') return fail(401,'Invalid email or password');
      current = body.email === customer.email ? customer : admin;
      return ok({ accessToken:'mock-access',refreshToken:'mock-refresh',user:current });
    }
    if (path === '/auth/register') {
      registrations.push(request.postDataJSON());
      return ok(customer);
    }
    if (path === '/auth/refresh') {
      refreshes++;
      if (refreshFails) return fail(401,'Refresh token invalid');
      if (request.postDataJSON().refreshToken !== 'mock-refresh') return fail(401,'Unexpected token');
      return ok({accessToken:'new-access',refreshToken:'new-refresh'});
    }
    if (path === '/auth/logout') {
      logouts++;
      return route.fulfill({json:{success:true,message:'Logout successful'}});
    }
    if (path === '/auth/me') return current ? ok(current) : fail(401,'Access token is required');
    if (path === '/wallet/balance') return ok({balanceKobo:440000,status:'active',currency:'NGN'});
    if (path.startsWith('/admin/')) {
      if (current?.role !== 'admin') return fail(403,'Administrator access required');
      if (expire && headers.authorization === 'Bearer mock-access') return fail(401,'Access token has expired');
      if (path === '/admin/dashboard') return ok(summary);
      if (path === '/admin/dashboard/customer-growth') return ok({growth});
    }
    return fail(404,'Route not found');
  });
  return { get refreshes(){return refreshes}, get registrations(){return registrations}, get logouts(){return logouts} };
}

async function login(page, email = admin.email, password = 'DevelopmentTest123!') {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', {exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
}

test('anonymous users cannot open the admin dashboard', async ({page}) => {
  await mockApi(page);
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading',{name:'Welcome back'})).toBeVisible();
});

test('admin login renders live-shaped metrics and signs out', async ({page}) => {
  const mock = await mockApi(page);
  await login(page);
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.getByText('Gross rental charges',{exact:true})).toBeVisible();
  await expect(page.getByText('124',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Recent transactions'})).toBeVisible();
  await expect(page.getByText('Sandbox',{exact:true})).toBeVisible();
  await expect(page.getByText('DEP-TEST-1',{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>[Object.keys(localStorage),Object.keys(sessionStorage)])).toEqual([[],[]]);
  if (process.env.SAVE_UI_SCREENSHOTS) await page.screenshot({path:'test-results/dashboard-preview.png',fullPage:true});
  await page.getByRole('link',{name:'My account'}).click();
  await expect(page.getByRole('heading',{name:'My account'})).toBeVisible();
  await page.getByRole('button',{name:'Sign out'}).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(mock.logouts).toBe(1);
});

test('invalid login displays the server error', async ({page}) => {
  await mockApi(page);
  await login(page,admin.email,'wrong-password');
  await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
  await expect(page).toHaveURL(/\/login$/);
});

test('customer registration checks confirmation and sends no role', async ({page}) => {
  const mock = await mockApi(page);
  await page.goto('/register');
  await page.getByLabel('First name').fill('Casey');
  await page.getByLabel('Last name').fill('Morgan');
  await page.getByLabel('Email address').fill(customer.email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByLabel('Confirm password').fill('DifferentTest123!');
  await page.getByRole('button',{name:'Create account'}).click();
  await expect(page.getByRole('alert')).toHaveText('Passwords do not match.');
  expect(mock.registrations).toHaveLength(0);
  await page.getByLabel('Confirm password').fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Create account'}).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(mock.registrations).toHaveLength(1);
  expect(mock.registrations[0].role).toBeUndefined();
  expect(mock.registrations[0].confirmPassword).toBe('DevelopmentTest123!');
});

test('customer is redirected away from admin route', async ({page}) => {
  await mockApi(page);
  await login(page,customer.email);
  await expect(page).toHaveURL(/\/customer$/);
  await expect(page.getByRole('heading',{name:'My wallet'})).toBeVisible();
  // Direct SPA navigation without a full reload.
  await page.evaluate(()=>{ history.pushState({},'', '/admin/dashboard'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page).toHaveURL(/\/customer$/);
  await expect(page.getByRole('heading',{name:'My wallet'})).toBeVisible();
  await page.getByRole('link',{name:'My account',exact:true}).click();
  await expect(page.getByRole('heading',{name:'My account'})).toBeVisible();
});

test('expired access token refreshes once for concurrent dashboard reads', async ({page}) => {
  const mock = await mockApi(page,{expire:true});
  await login(page);
  await expect(page.getByRole('heading',{name:'Recent transactions'})).toBeVisible();
  expect(mock.refreshes).toBe(1);
});

test('failed refresh returns to login', async ({page}) => {
  const mock = await mockApi(page,{expire:true,refreshFails:true});
  await login(page);
  await expect.poll(()=>mock.refreshes).toBe(1);
  await expect(page).toHaveURL(/\/login$/);
});

test('mobile navigation opens and dashboard does not overflow viewport', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await mockApi(page);
  await login(page);
  await expect(page.getByRole('heading',{name:'Recent transactions'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.SAVE_UI_SCREENSHOTS) await page.screenshot({path:'test-results/mobile-preview.png',fullPage:true});
  await page.getByRole('button',{name:'Open navigation'}).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  await page.getByRole('link',{name:'My account'}).click();
  await expect(page.getByRole('heading',{name:'My account'})).toBeVisible();
});
