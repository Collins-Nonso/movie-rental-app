import { test,expect } from '@playwright/test';
const customer={id:'customer-fixture',firstName:'Casey',lastName:'Morgan',email:'customer@example.test',role:'customer',isActive:true};
const admin={...customer,id:'admin-fixture',role:'admin',email:'admin@example.test'};
const movie={_id:'movie-1',title:'Beyond the Horizon',genres:['Science Fiction','Adventure'],description:'A voyage into the unknown.',language:'English',releaseYear:2026,durationMinutes:135,rentalPriceKobo:250000,rentalDurationHours:48,isPublished:true,isAvailable:true};
const second={...movie,_id:'movie-2',title:'The Last Journey',genres:['Action','Drama'],rentalPriceKobo:150000};
const draft={...movie,_id:'draft-1',title:'Hidden draft',isPublished:false};
const paidInvoice={_id:'invoice-1',invoiceNumber:'INV-CUSTOMER-001',description:'Beyond the Horizon rental',amountKobo:250000,currency:'NGN',status:'paid',issuedAt:'2026-12-20T12:00:00Z',paidAt:'2026-12-20T12:00:00Z',rental:'rental-1',transaction:'tx-1'};
const activeRental={_id:'rental-1',movie,invoice:'invoice-1',transaction:'tx-1',status:'active',rentalPriceKobo:250000,currency:'NGN',rentalDurationHours:48,startDate:new Date().toISOString(),endDate:new Date(Date.now()+47*3600000).toISOString()};
const expiredRental={...activeRental,_id:'rental-2',movie:second,status:'expired',endDate:'2026-01-01T00:00:00Z',invoice:null};
async function mock(page,options={}){
  let current=null, balance=options.balance??500000, price=movie.rentalPriceKobo, committed=null, fail=options.fail||'', detailReads=0, catalogueFails=options.catalogueFails||0;
  const requests=[],writes=[];
  const rows=(items,url)=>{const page=Number(url.searchParams.get('page')||1),limit=Number(url.searchParams.get('limit')||10);return {items:items.slice((page-1)*limit,page*limit),pagination:{total:items.length,totalPages:Math.ceil(items.length/limit)}};};
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.replace('/api/v1',''),method=req.method(),body=method==='POST'?req.postDataJSON():null;
    requests.push({path,method,params:Object.fromEntries(url.searchParams),body});
    const ok=data=>route.fulfill({json:{success:true,data}});
    const bad=(status,message)=>route.fulfill({status,json:{success:false,message}});
    if(path==='/auth/login'){current=body.email===admin.email?admin:customer;return ok({accessToken:'mock-access',refreshToken:'mock-refresh',user:current});}
    if(path==='/auth/me')return ok(current);
    if(path==='/auth/logout')return route.fulfill({json:{success:true}});
    if(path==='/auth/refresh')return ok({accessToken:'renewed',refreshToken:'renewed-refresh'});
    if(path==='/movies'){if(catalogueFails-->0)return bad(500,'Unavailable');return ok([{...movie,rentalPriceKobo:price},second,draft]);}
    if(path==='/movies/movie-1'){detailReads++;return ok({...movie,rentalPriceKobo:price,...(options.trailer?{trailerUrl:options.trailer}:{})});}
    if(path==='/movies/movie-2')return ok(second);
    if(path==='/movies/draft-1')return bad(404,'Movie not found');
    if(path==='/admin/dashboard')return ok({customers:{total:0},movies:{total:0},rentals:{total:0},wallets:{totalBalanceKobo:0},recentCustomers:[],recentTransactions:[]});
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    if(current?.role!=='customer')return bad(403,'Customer access required');
    if(path==='/wallet/balance')return ok({balanceKobo:balance,currency:'NGN',status:options.walletStatus||'active'});
    if(path==='/rentals/checkout'){
      writes.push(body);
      if(options.delay)await new Promise(r=>setTimeout(r,options.delay));
      if(fail==='401'){fail='';return bad(401,'Access token has expired');}
      if(committed&&body.checkoutReference===committed) return ok({rental:activeRental,invoice:{...paidInvoice,id:paidInvoice._id},replayed:true});
      if(committed)return bad(409,'An active rental already exists');
      if(balance<price)return bad(409,'Insufficient wallet balance');
      balance-=price;committed=body.checkoutReference;
      if(fail==='lost'){fail='';return route.abort('failed');}
      return ok({rental:activeRental,invoice:{...paidInvoice,id:paidInvoice._id},transaction:{status:'successful'},replayed:false});
    }
    if(path==='/rentals'){
      const all=[...(options.existing||committed?[activeRental]:[]),expiredRental,...(options.many?Array.from({length:11},(_,i)=>({...expiredRental,_id:'extra-'+i,movieTitle:'Archived movie '+i,movie:null})):[])];
      const status=url.searchParams.get('status');
      return ok(rows(status?all.filter(r=>r.status===status):all,url));
    }
    if(path==='/invoices')return ok(rows(options.existing||committed?[paidInvoice]:[],url));
    if(path==='/rentals/rental-1'&&(options.existing||committed))return ok(activeRental);
    if(path==='/rentals/rental-2')return ok(expiredRental);
    if(path==='/invoices/invoice-1'&&(options.existing||committed))return ok(paidInvoice);
    return bad(404,'Record not found');
  });
  return {requests,writes,setPrice:p=>{price=p;},get balance(){return balance;},get detailReads(){return detailReads;}};
}
async function login(page,email=customer.email){
  await page.goto('/login');await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(email===admin.email?/\/admin\/dashboard$/:/\/customer$/);
}
async function movieDetails(page){
  await page.getByRole('link',{name:'Movie catalogue',exact:true}).click();
  await page.getByRole('link',{name:/Beyond the Horizon/}).click();
  await expect(page.getByRole('heading',{name:'Beyond the Horizon'})).toBeVisible();
}
const review=page=>page.getByRole('button',{name:'Review checkout',exact:true});
const confirm=page=>page.getByRole('button',{name:'Confirm and rent',exact:true});
test('customer dashboard loads wallet catalogue and library; catalogue filters and excludes draft',async({page})=>{
  await mock(page,{existing:true});await login(page);
  await expect(page.getByRole('heading',{name:'My wallet'})).toBeVisible();
  await expect(page.getByText('₦5,000.00',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Active rentals'})).toBeVisible();
  if(process.env.SAVE_UI_SCREENSHOTS)await page.screenshot({path:'test-results/customer-dashboard.png',fullPage:true});
  await page.getByRole('link',{name:'Movie catalogue',exact:true}).click();
  await expect(page.getByText('2 movies found')).toBeVisible();
  await expect(page.getByText('Hidden draft')).toHaveCount(0);
  await page.getByLabel('Search movies').fill('last');
  await expect(page.getByText('1 movie found')).toBeVisible();
  await page.getByLabel('Genre').selectOption('Adventure');
  await expect(page.getByText('No movies match your filters.')).toBeVisible();
  await page.getByRole('button',{name:'Clear filters'}).click();
  await expect(page.getByText('2 movies found')).toBeVisible();
});
test('catalogue error is recoverable by explicit retry',async({page})=>{
  const m=await mock(page);await login(page);
  await page.getByRole('link',{name:'Movie catalogue',exact:true}).click();
  await expect(page.getByText('2 movies found')).toBeVisible();
  // Force just the next list request to fail with a later route, then remove it.
  await page.route('**/api/v1/movies',r=>r.fulfill({status:500,json:{success:false}}),{times:1});
  await page.getByRole('button',{name:'Refresh'}).click();
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  await page.getByRole('button',{name:'Retry'}).click();
  await expect(page.getByText('2 movies found')).toBeVisible();expect(m.writes).toHaveLength(0);
});
test('checkout cancellation never debits; confirmed purchase sends only movie and reference',async({page})=>{
  const m=await mock(page,{delay:250});await login(page);await movieDetails(page);
  await review(page).click();await page.getByRole('button',{name:'Cancel',exact:true}).click();expect(m.writes).toHaveLength(0);
  await review(page).click();
  await confirm(page).evaluate(b=>{b.click();b.click();});
  await expect(page).toHaveURL(/\/customer\/rentals\/rental-1$/);
  expect(m.writes).toHaveLength(1);expect(Object.keys(m.writes[0]).sort()).toEqual(['checkoutReference','movieId']);expect(m.writes[0].movieId).toBe('movie-1');expect(m.balance).toBe(250000);
  await expect(page.getByText('Rental confirmed. Your rental and invoice are ready.')).toBeVisible();
  await page.getByRole('link',{name:'View invoice'}).click();await expect(page.getByRole('heading',{name:'INV-CUSTOMER-001'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Print invoice'})).toBeVisible();
  await page.emulateMedia({media:'print'});
  await expect(page.getByRole('button',{name:'Print invoice'})).toBeHidden();
  await expect(page.getByRole('heading',{name:'INV-CUSTOMER-001'})).toBeVisible();
  await page.emulateMedia({media:'screen'});
  await page.getByRole('link',{name:'Overview',exact:true}).click();await expect(page.getByText('₦2,500.00',{exact:true}).first()).toBeVisible();
  expect(await page.evaluate(()=>Object.keys(sessionStorage))).toEqual([]);
});
test('lost successful checkout response retains reference after reload and only explicit retry replays it',async({page})=>{
  const m=await mock(page,{fail:'lost'});await login(page);await movieDetails(page);await review(page).click();await confirm(page).click();
  await expect(page.getByText('Previous checkout needs confirmation')).toBeVisible();expect(m.writes).toHaveLength(1);expect(m.balance).toBe(250000);
  // New login after reload; no tokens are stored. The non-secret reference survives the tab reload.
  await page.reload();await expect(page).toHaveURL(/\/login$/);await login(page);await movieDetails(page);
  await expect(page.getByText('Previous checkout needs confirmation')).toBeVisible();
  expect(m.writes).toHaveLength(1);
  await page.getByRole('button',{name:'Review previous checkout'}).click();
  await page.getByRole('button',{name:'Retry same checkout'}).click();
  await expect(page).toHaveURL(/\/customer\/rentals\/rental-1$/);
  expect(m.writes).toHaveLength(2);expect(m.writes[1]).toEqual(m.writes[0]);expect(m.balance).toBe(250000);
});
test('401 checkout is not automatically replayed',async({page})=>{
  const m=await mock(page,{fail:'401'});await login(page);await movieDetails(page);await review(page).click();await confirm(page).click();
  await expect(page.getByText('Previous checkout needs confirmation')).toBeVisible();expect(m.writes).toHaveLength(1);expect(m.balance).toBe(500000);
  await page.getByRole('button',{name:'Review previous checkout'}).click();await page.getByRole('button',{name:'Retry same checkout'}).click();
  await expect(page).toHaveURL(/\/customer\/rentals\/rental-1$/);expect(m.writes[1]).toEqual(m.writes[0]);
});
test('checkout blocks insufficient wallet balance',async({page})=>{
  const m=await mock(page,{balance:10});await login(page);await movieDetails(page);
  await expect(page.getByText('Insufficient wallet balance or invalid rental pricing.')).toBeVisible();
  await expect(review(page)).toBeDisabled();expect(m.writes).toHaveLength(0);
});
test('checkout blocks a suspended wallet even with sufficient balance',async({page})=>{
  const m=await mock(page,{walletStatus:'suspended'});await login(page);await movieDetails(page);
  await expect(page.getByText('Your wallet is not active.')).toBeVisible();
  await expect(review(page)).toBeDisabled();expect(m.writes).toHaveLength(0);
});
test('price changed during confirmation requires fresh review, no debit',async({page})=>{
  const m=await mock(page);await login(page);await movieDetails(page);await review(page).click();m.setPrice(300000);await confirm(page).click();
  await expect(page.getByRole('alert')).toContainText('price, duration or availability changed');
  await expect(page.getByText('₦3,000.00',{exact:true})).toBeVisible();expect(m.writes).toHaveLength(0);
});
test('rental library filters paginates and shows expired details without playback',async({page})=>{
  const m=await mock(page,{existing:true,many:true});await login(page);
  await page.getByRole('link',{name:'My rentals',exact:true}).click();await expect(page.getByRole('heading',{name:'My rentals'})).toBeVisible();
  await page.getByLabel('Status').selectOption('expired');await expect(page.getByText('12 records · Page 1 of 2')).toBeVisible();
  await page.getByRole('button',{name:'Next'}).click();await expect(page.getByText('12 records · Page 2 of 2')).toBeVisible();await expect(page.getByRole('button',{name:'Next'})).toBeDisabled();
  await page.getByRole('button',{name:'Previous'}).click();await page.getByRole('link',{name:/The Last Journey/}).click();
  await expect(page.getByRole('heading',{name:'The Last Journey'})).toBeVisible();await expect(page.getByText('Expired',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Watch movie'})).toHaveCount(0);expect(m.requests.some(r=>r.path==='/rentals'&&r.params.status==='expired'&&r.params.page==='2')).toBe(true);
});
test('invoice and linked rental details are read-only; missing owned record shows server error',async({page})=>{
  await mock(page,{existing:true});await login(page);await page.getByRole('link',{name:'My invoices',exact:true}).click();
  await page.getByLabel('Status').selectOption('paid');await page.getByRole('link',{name:/INV-CUSTOMER-001/}).click();
  await expect(page.getByRole('heading',{name:'INV-CUSTOMER-001'})).toBeVisible();await expect(page.getByText('₦2,500.00',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'View rental'}).click();await expect(page.getByRole('heading',{name:'Beyond the Horizon'})).toBeVisible();
  await page.evaluate(()=>{history.pushState({},'','/customer/invoices/other-user-invoice');dispatchEvent(new PopStateEvent('popstate'));});
  await expect(page.getByRole('alert')).toContainText('Record not found');await expect(page.getByRole('heading',{name:'INV-CUSTOMER-001'})).toHaveCount(0);
});
test('anonymous and admin users cannot access customer-only routes',async({page})=>{
  await mock(page);
  const paths=['movies','movies/movie-1','rentals','rentals/rental-1','invoices','invoices/invoice-1','account'];
  for(const path of paths){await page.goto('/customer/'+path);await expect(page).toHaveURL(/\/login$/);}
  await login(page,admin.email);
  for(const path of paths){await page.evaluate(p=>{history.pushState({},'','/customer/'+p);dispatchEvent(new PopStateEvent('popstate'));},path);await expect(page).toHaveURL(/\/admin\/dashboard$/);}
});
test('mobile catalogue, movie detail and checkout dialog fit viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});await mock(page);await login(page);
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('link',{name:'Movie catalogue',exact:true}).click();
  await expect(page.getByText('2 movies found')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole('complementary',{name:'Customer navigation'})).toBeHidden();
  if(process.env.SAVE_UI_SCREENSHOTS)await page.screenshot({path:'test-results/customer-mobile-catalogue.png',fullPage:true});
  await page.getByRole('link',{name:/Beyond the Horizon/}).click();await review(page).click();
  await expect(page.getByRole('dialog')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const bounds=await page.getByRole('dialog').boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(390);
  if(process.env.SAVE_UI_SCREENSHOTS)await page.screenshot({path:'test-results/customer-mobile-checkout.png',fullPage:true});
});

test('movie trailer plays on details page without checkout',async({page})=>{
  await page.route('https://www.youtube-nocookie.com/**',route=>route.fulfill({body:'<html><body>Trailer fixture</body></html>',contentType:'text/html'}));
  const m=await mock(page,{trailer:'https://youtu.be/abcdefghijk'});await login(page);await movieDetails(page);
  await page.getByRole('button',{name:'Play trailer'}).click();
  await expect(page.locator('iframe[title="Beyond the Horizon trailer"]')).toHaveAttribute('src','https://www.youtube-nocookie.com/embed/abcdefghijk');
  expect(m.writes).toHaveLength(0);
});
