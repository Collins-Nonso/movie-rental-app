import {test,expect} from '@playwright/test';
const key='movie-shop:theme';
const admin={id:'admin-theme',firstName:'Alex',lastName:'Morgan',email:'admin@example.test',role:'admin',isActive:true};
const customer={id:'customer-theme',firstName:'Casey',lastName:'Morgan',email:'customer@example.test',role:'customer',isActive:true};
async function mock(page){
  let user=null;
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname.replace('/api/v1','');
    const ok=data=>route.fulfill({json:{success:true,data}});
    if(path==='/auth/login'){user=req.postDataJSON().email===admin.email?admin:customer;return ok({accessToken:'test-access',refreshToken:'test-refresh',user});}
    if(path==='/auth/me')return ok(user);
    if(path==='/admin/dashboard')return ok({customers:{},movies:{},rentals:{},wallets:{},payments:{},revenue:{},recentTransactions:[],recentCustomers:[]});
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    if(path==='/wallet/balance')return ok({balanceKobo:100000,currency:'NGN',status:'active'});
    if(path==='/movies'||path==='/invoices'||path==='/rentals')return ok([]);
    if(path==='/auth/logout'){user=null;return route.fulfill({json:{success:true,message:'Logged out'}});}
    return route.fulfill({status:404,json:{success:false,message:'Not found'}});
  });
}
async function login(page,email){
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(email===admin.email?/\/admin\/dashboard$/:/\/customer$/);
}
const theme=page=>page.locator('html');

test('Movie Shop replaces the browser title and loads branded site icons',async({page})=>{
  await page.goto('/login');
  await expect(page).toHaveTitle('Movie Shop | Workspace');
  await expect(page.locator('.auth-art .brand strong')).toHaveText('Movie Shop');
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href','/movie-shop.svg');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href','/apple-touch-icon.png');
  await expect.poll(()=>page.locator('.auth-art img.movie-shop-mark').first().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await page.getByRole('link',{name:'Create an account'}).click();
  await expect(page.getByText('Movie Shop · Secure access')).toBeVisible();
});

test('theme follows OS until explicit selection and persists across reload',async({page})=>{
  await page.emulateMedia({colorScheme:'dark'});await page.goto('/login');
  await expect(theme(page)).toHaveAttribute('data-theme','dark');
  expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBeNull();
  await page.emulateMedia({colorScheme:'light'});
  await expect(theme(page)).toHaveAttribute('data-theme','light');
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(theme(page)).toHaveAttribute('data-theme','dark');
  await expect(page.locator('.auth-form-panel')).toHaveCSS('background-color','rgb(25, 42, 60)');
  await page.reload();
  await expect(theme(page)).toHaveAttribute('data-theme','dark');
  await page.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(theme(page)).toHaveAttribute('data-theme','light');
  expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBe('light');
});

test('signed-in customer can toggle themes without losing authentication or storing credentials',async({page})=>{
  await mock(page);await page.emulateMedia({colorScheme:'light'});await page.goto('/login');
  await login(page,customer.email);
  await expect(page.getByRole('link',{name:'Movie Shop overview'})).toBeVisible();
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(theme(page)).toHaveAttribute('data-theme','dark');
  await expect(page.locator('.topbar')).toHaveCSS('background-color','rgb(25, 42, 60)');
  await expect(page.locator('.customer-summary .panel').first()).toHaveCSS('background-color','rgb(25, 42, 60)');
  await page.getByRole('link',{name:'My account',exact:true}).click();
  await expect(page.getByRole('heading',{name:'My account'})).toBeVisible();
  await expect(theme(page)).toHaveAttribute('data-theme','dark');
  expect(await page.evaluate(()=>[Object.keys(localStorage),Object.keys(sessionStorage)])).toEqual([[key],[]]);
});

test('administrator theme is shared with login and remains usable on mobile',async({page})=>{
  await mock(page);await page.emulateMedia({colorScheme:'light'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/login');await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await login(page,admin.email);
  await expect(theme(page)).toHaveAttribute('data-theme','dark');
  await page.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(theme(page)).toHaveAttribute('data-theme','light');
  await page.getByRole('button',{name:'Open navigation'}).click();
  await expect(page.getByRole('link',{name:'Movie Shop overview'})).toBeVisible();
  await page.getByRole('button',{name:'Close navigation'}).last().click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});

test('theme choice synchronizes across tabs and never requires login',async({page,context})=>{
  await page.emulateMedia({colorScheme:'light'});await page.goto('/login');
  const other=await context.newPage();
  await other.emulateMedia({colorScheme:'light'});await other.goto('/login');
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(theme(other)).toHaveAttribute('data-theme','dark');
  await other.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(theme(page)).toHaveAttribute('data-theme','light');
  await other.close();
});
