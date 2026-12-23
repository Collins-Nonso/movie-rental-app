import { test, expect } from '@playwright/test';

const admin={id:'admin-test',firstName:'Alex',lastName:'Morgan',email:'admin@example.test',role:'admin',isActive:true};
const customer={id:'customer-1',firstName:'Casey',lastName:'Morgan',fullName:'Casey Morgan',email:'casey@example.test',phone:null,role:'customer',isActive:true,status:'active',createdAt:'2026-12-18T12:00:00Z',wallet:{id:'wallet-1',balanceKobo:500000,currency:'NGN',status:'active'},statistics:{totalRentals:2,activeRentals:1,totalInvoices:2,totalTransactions:3,activeSessions:1},recentTransactions:[],recentAuditLogs:[]};
const initialMovie={_id:'movie-1',title:'Beyond the Horizon',description:'Fictional adventure',genres:['Adventure','Drama'],releaseYear:2026,durationMinutes:120,language:'English',posterUrl:null,rentalPriceKobo:250000,rentalDurationHours:48,isAvailable:true,isPublished:true};
const wallet={_id:'wallet-1',user:{_id:customer.id,firstName:customer.firstName,lastName:customer.lastName,email:customer.email},balanceKobo:500000,currency:'NGN',status:'active',updatedAt:'2026-12-18T12:00:00Z',recentAuditLogs:[]};
const transaction={_id:'tx-1',user:wallet.user,wallet:wallet._id,type:'deposit',amountKobo:500000,currency:'NGN',provider:'OPay',reference:'DEPOSIT-EXAMPLE',providerReference:'PROVIDER-EXAMPLE',status:'successful',createdAt:'2026-12-18T12:00:00Z'};
const summary={customers:{total:1,active:1},movies:{total:1,published:1},rentals:{total:2,active:1},wallets:{totalBalanceKobo:500000},payments:{},revenue:{grossRentalCollectionsKobo:250000,rentalPaymentCount:1},recentCustomers:[],recentTransactions:[]};

async function mock(page,{failWalletWrite=false,failFirstMovieList=false,pagedTransactions=false}={}) {
  let movies=[structuredClone(initialMovie)], user=structuredClone(customer), account=structuredClone(wallet), current=null;
  const requests=[];
  let movieReads=0;
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname.replace('/api/v1',''),method=req.method(),body=req.headers()['content-type']?.includes('application/json')?req.postDataJSON():null;
    requests.push({path,method,body,params:Object.fromEntries(url.searchParams)});
    const ok=(data,status=200)=>route.fulfill({status,json:{success:true,data}});
    const fail=(status,message)=>route.fulfill({status,json:{success:false,message}});
    if(path==='/auth/login'){current=body.email===customer.email?user:admin;return ok({accessToken:'mock-access',refreshToken:'mock-refresh',user:current});}
    if(path==='/auth/me')return ok(current);
    if(path==='/auth/logout')return ok({});
    if(path==='/wallet/balance')return ok({balanceKobo:account.balanceKobo,status:account.status,currency:'NGN'});
    if(current?.role!=='admin')return fail(403,'Administrator access required');
    if(path==='/admin/dashboard')return ok(summary);
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    if(path==='/movies/admin'){
      movieReads++;
      if(failFirstMovieList&&movieReads===1)return fail(500,'Internal error');
      return ok(movies);
    }
    if(path.startsWith('/images/admin/movies/')&&path.endsWith('/poster')){
      const m=movies.find(m=>m._id===path.split('/')[4]);
      if(method==='PUT'){m.posterRevision='12345678-1234-1234-1234-123456789abc';return ok({revision:m.posterRevision});}
      if(method==='GET')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jpL8AAAAASUVORK5CYII=','base64')});
    }
    if(path.startsWith('/movies/admin/'))return ok(movies.find(m=>m._id===path.split('/').at(-1)));
    if(path==='/movies'&&method==='POST'){const m={...body,_id:'movie-2'};movies.push(m);return ok(m,201);}
    if(path.startsWith('/movies/')&&method==='PATCH'){const m=movies.find(m=>m._id===path.split('/').at(-1));Object.assign(m,body);return ok(m);}
    if(path.startsWith('/movies/')&&method==='DELETE'){const id=path.split('/').at(-1);const m=movies.find(m=>m._id===id);movies=movies.filter(r=>r._id!==id);return ok({id,title:m.title,isDeleted:true});}
    if(path==='/admin/customers'){
      const rows=[user].filter(r=>(!url.searchParams.get('search')||r.email.includes(url.searchParams.get('search')))&&(!url.searchParams.get('status')||r.status===url.searchParams.get('status')));
      return route.fulfill({json:{success:true,data:rows,pagination:{total:rows.length,totalPages:1}}});
    }
    if(path==='/admin/customers/customer-1/status'){
      user.isActive=body.isActive;user.status=body.isActive?'active':'suspended';return ok({customer:user,changed:true,revokedSessions:1});
    }
    if(path==='/admin/customers/customer-1/revoke-sessions'){user.statistics.activeSessions=0;return ok({revokedSessions:1});}
    if(path==='/admin/customers/customer-1')return ok(user);
    if(path==='/admin/wallets'){
      const rows=[account].filter(r=>!url.searchParams.get('status')||r.status===url.searchParams.get('status'));return ok({items:rows,pagination:{total:rows.length,totalPages:1}});
    }
    if(path==='/admin/wallets/wallet-1/status'){
      if(failWalletWrite)return fail(500,'Unable to confirm action');
      account.status=body.status;return ok(account);
    }
    if(path==='/admin/wallets/wallet-1')return ok(account);
    if(path==='/admin/transactions'){
      const source=pagedTransactions ? Array.from({length:12},(_,i)=>({...transaction,_id:'tx-'+(i+1),reference:'PAGE-REF-'+(i+1)})) : [transaction];
      const rows=source.filter(r=>(!url.searchParams.get('search')||r.reference.includes(url.searchParams.get('search')))&&(!url.searchParams.get('type')||r.type===url.searchParams.get('type'))&&(!url.searchParams.get('status')||r.status===url.searchParams.get('status')));
      const pageNo=Number(url.searchParams.get('page')||1),limit=Number(url.searchParams.get('limit')||10);
      return ok({items:rows.slice((pageNo-1)*limit,pageNo*limit),pagination:{total:rows.length,totalPages:Math.ceil(rows.length/limit)}});
    }
    if(path==='/admin/transactions/tx-1')return ok(transaction);
    return fail(404,'Not found');
  });
  return {requests,get account(){return account},get user(){return user}};
}
async function login(page,email=admin.email) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(email===admin.email?/\/admin\/dashboard$/:/\/customer$/);
}
async function navigate(page,name){
  await page.getByRole('link',{name,exact:true}).click();
}
const dialog=page=>page.getByRole('dialog');
async function reasonAction(page,title,reason){
  await dialog(page).getByRole('button',{name:title,exact:true}).click();
  await dialog(page).getByLabel('Reason (required)').fill(reason);
  await dialog(page).getByRole('button',{name:title,exact:true}).click();
}

test('movie catalogue searches and filters existing titles',async({page})=>{
  await mock(page);await login(page);await navigate(page,'Movies');
  await expect(page.getByText('Beyond the Horizon',{exact:true})).toBeVisible();
  if(process.env.SAVE_UI_SCREENSHOTS) await page.screenshot({path:'test-results/movies-desktop.png',fullPage:true});
  await page.getByRole('combobox',{name:'Visibility',exact:true}).selectOption('draft');
  await expect(page.getByText('No records found.')).toBeVisible();
  await page.getByRole('combobox',{name:'Visibility',exact:true}).selectOption('');
  await page.getByLabel('Search movies').fill('Adventure');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page.getByText('Beyond the Horizon',{exact:true})).toBeVisible();
  await page.getByLabel('Search movies').fill('nothing matches');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect(page.getByText('No records found.')).toBeVisible();
  await page.getByRole('button',{name:'Clear',exact:true}).click();
  await expect(page.getByText('Beyond the Horizon',{exact:true})).toBeVisible();
});

test('movie creates draft, edits and publishes, then archives with confirmation',async({page})=>{
  const m=await mock(page);await login(page);await navigate(page,'Movies');
  await page.getByRole('button',{name:'Add movie'}).click();
  await dialog(page).getByLabel('Movie title').fill('Disposable movie');
  await dialog(page).getByLabel('Description').fill('Fictional test film');
  await dialog(page).getByRole('checkbox',{name:'Drama',exact:true}).check();
  await dialog(page).getByRole('checkbox',{name:'Action',exact:true}).check();
  await dialog(page).getByLabel('Rental price (₦)').fill('1500.25');
  await dialog(page).getByRole('button',{name:'Create movie'}).click();
  await expect(page.getByText('Disposable movie',{exact:true})).toBeVisible();
  const created=m.requests.find(r=>r.path==='/movies'&&r.method==='POST');
  expect(created.body.rentalPriceKobo).toBe(150025);
  expect(created.body.isPublished).toBe(false);
  expect(created.body.genres).toEqual(['Drama','Action']);
  await page.getByRole('button',{name:'Edit Disposable movie'}).click();
  await dialog(page).getByLabel('Published in public catalogue').check();
  await dialog(page).getByLabel('Rental price (₦)').fill('2000.50');
  await dialog(page).getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByRole('row').filter({hasText:'Disposable movie'})).toContainText('Published');
  const updated=m.requests.find(r=>r.method==='PATCH'&&r.path==='/movies/movie-2');
  expect(updated.body.rentalPriceKobo).toBe(200050);
  expect(updated.body.isPublished).toBe(true);
  await page.getByRole('button',{name:'Archive Disposable movie'}).click();
  await dialog(page).getByRole('button',{name:'Cancel'}).click();
  expect(m.requests.filter(r=>r.method==='DELETE')).toHaveLength(0);
  await page.getByRole('button',{name:'Archive Disposable movie'}).click();
  await dialog(page).getByRole('button',{name:'Archive movie',exact:true}).click();
  await expect(page.getByText('Disposable movie',{exact:true})).toHaveCount(0);
  expect(m.requests.filter(r=>r.method==='DELETE'&&r.path==='/movies/movie-2')).toHaveLength(1);
});

test('movie validation blocks invalid decimal and list errors can retry',async({page})=>{
  const m=await mock(page,{failFirstMovieList:true});await login(page);await navigate(page,'Movies');
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  await page.getByRole('button',{name:'Retry'}).click();
  await expect(page.getByText('Beyond the Horizon',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Add movie'}).click();
  await dialog(page).getByLabel('Movie title').fill('Invalid movie');
  await dialog(page).getByLabel('Description').fill('Test');
  await dialog(page).getByRole('checkbox',{name:'Drama',exact:true}).check();
  await dialog(page).getByLabel('Rental price (₦)').fill('1.001');
  await dialog(page).getByRole('button',{name:'Create movie'}).click();
  await expect(dialog(page).getByRole('alert')).toContainText('two decimal places');
  expect(m.requests.filter(r=>r.path==='/movies'&&r.method==='POST')).toHaveLength(0);
});

test('customer search and status filter send server query; details load',async({page})=>{
  const m=await mock(page);await login(page);await navigate(page,'Customers');
  await expect(page.getByText('Casey Morgan',{exact:true})).toBeVisible();
  await page.getByLabel('Search name or email').fill('casey@example.test');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await expect.poll(()=>m.requests.some(r=>r.path==='/admin/customers'&&r.params.search==='casey@example.test')).toBe(true);
  await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('active');
  await expect.poll(()=>m.requests.some(r=>r.path==='/admin/customers'&&r.params.status==='active')).toBe(true);
  await page.getByRole('button',{name:'View Casey Morgan'}).click();
  await expect(dialog(page).getByText('Account activity')).toBeVisible();
  await expect(dialog(page).getByText('₦5,000.00')).toBeVisible();
});

test('customer suspend, reactivate and revoke require reason and send minimal payload',async({page})=>{
  const m=await mock(page);await login(page);await navigate(page,'Customers');
  await page.getByRole('button',{name:'View Casey Morgan'}).click();
  await dialog(page).getByRole('button',{name:'Suspend customer',exact:true}).click();
  await dialog(page).getByRole('button',{name:'Suspend customer',exact:true}).click();
  expect(m.requests.filter(r=>r.method==='PATCH')).toHaveLength(0);
  await dialog(page).getByLabel('Reason (required)').fill('Disposable test account');
  await dialog(page).getByRole('button',{name:'Suspend customer',exact:true}).click();
  await expect(dialog(page).getByRole('button',{name:'Reactivate customer'})).toBeVisible();
  await reasonAction(page,'Reactivate customer','Restore disposable account');
  await expect(dialog(page).getByRole('button',{name:'Revoke sessions'})).toBeVisible();
  await reasonAction(page,'Revoke sessions','Test session revocation');
  await expect(dialog(page).getByRole('button',{name:'Revoke sessions'})).toBeVisible();
  const changes=m.requests.filter(r=>r.path==='/admin/customers/customer-1/status'&&r.method==='PATCH');
  expect(changes.map(r=>r.body)).toEqual([{isActive:false,reason:'Disposable test account'},{isActive:true,reason:'Restore disposable account'}]);
  expect(m.requests.find(r=>r.path.endsWith('/revoke-sessions')).body).toEqual({reason:'Test session revocation'});
  expect(m.user.wallet.balanceKobo).toBe(500000);
});

test('wallet suspend and reactivate preserve balance with exact status payload',async({page})=>{
  const m=await mock(page);await login(page);await navigate(page,'Wallets');
  await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('active');
  await expect.poll(()=>m.requests.some(r=>r.path==='/admin/wallets'&&r.params.status==='active')).toBe(true);
  await page.getByRole('button',{name:'View wallet-1'}).click();
  await reasonAction(page,'Suspend wallet','Test wallet suspension');
  await expect(dialog(page).getByRole('button',{name:'Reactivate wallet'})).toBeVisible();
  await reasonAction(page,'Reactivate wallet','Restore test wallet');
  await expect(dialog(page).getByRole('button',{name:'Suspend wallet'})).toBeVisible();
  expect(m.requests.filter(r=>r.path.endsWith('/wallet-1/status')).map(r=>r.body)).toEqual([{status:'suspended',reason:'Test wallet suspension'},{status:'active',reason:'Restore test wallet'}]);
  expect(m.account.balanceKobo).toBe(500000);
  await expect(dialog(page).getByText('₦5,000.00')).toBeVisible();
});

test('wallet write failure refreshes details without automatic mutation retry',async({page})=>{
  const m=await mock(page,{failWalletWrite:true});await login(page);await navigate(page,'Wallets');
  await page.getByRole('button',{name:'View wallet-1'}).click();
  await reasonAction(page,'Suspend wallet','Test failed write');
  await expect(dialog(page).getByRole('alert')).toContainText('Action not confirmed');
  expect(m.requests.filter(r=>r.path.endsWith('/wallet-1/status'))).toHaveLength(1);
  expect(m.account.status).toBe('active');
});

test('transaction reference and filters work; transaction details stay read-only',async({page})=>{
  const m=await mock(page);await login(page);await navigate(page,'Transactions');
  await page.getByLabel('Search transaction reference').fill('DEPOSIT-EXAMPLE');
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await page.getByRole('combobox',{name:'Type',exact:true}).selectOption('deposit');
  await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('successful');
  await expect.poll(()=>m.requests.some(r=>r.path==='/admin/transactions'&&r.params.search==='DEPOSIT-EXAMPLE'&&r.params.type==='deposit'&&r.params.status==='successful')).toBe(true);
  await page.getByRole('button',{name:'View DEPOSIT-EXAMPLE'}).click();
  await expect(dialog(page).getByText('PROVIDER-EXAMPLE')).toBeVisible();
  await expect(dialog(page).getByText('Transactions are read-only.',{exact:false})).toBeVisible();
  expect(m.requests.filter(r=>r.path.startsWith('/admin/transactions')&&r.method!=='GET')).toHaveLength(0);
});

test('all new administration routes reject anonymous and customer users',async({page})=>{
  const m=await mock(page);
  for(const route of ['movies','customers','wallets','transactions']){
    await page.goto('/admin/'+route);
    await expect(page).toHaveURL(/\/login$/);
  }
  await login(page,customer.email);
  for(const route of ['movies','customers','wallets','transactions']){
    await page.evaluate(path=>{history.pushState({},'',path);dispatchEvent(new PopStateEvent('popstate'));},'/admin/'+route);
    await expect(page).toHaveURL(/\/customer$/);
  }
  expect(m.requests.filter(r=>r.path.startsWith('/admin/')||r.path.startsWith('/movies/admin'))).toHaveLength(0);
});

test('mobile management navigation, table scrolling and form stay within viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await mock(page);await login(page);
  for(const [name,heading] of [['Movies','Movie management'],['Customers','Customer management'],['Wallets','Wallet management'],['Transactions','Transaction management']]){
    await page.getByRole('button',{name:'Open navigation'}).click();
    await navigate(page,name);
    await expect(page.getByRole('heading',{name:heading})).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await expect(page.getByRole('complementary',{name:'Admin navigation'})).toBeHidden();
  if(process.env.SAVE_UI_SCREENSHOTS)await page.screenshot({path:'test-results/transactions-mobile.png',fullPage:true});
  await page.getByRole('button',{name:'Open navigation'}).click();await navigate(page,'Movies');
  await page.getByRole('button',{name:'Add movie'}).click();
  await expect(dialog(page).getByLabel('Movie title')).toBeVisible();
  const box=await dialog(page).boundingBox();expect(box.width).toBeLessThanOrEqual(390);
});

test('server pagination navigates transaction pages and disables next at the end',async({page})=>{
  const m=await mock(page,{pagedTransactions:true});await login(page);await navigate(page,'Transactions');
  await expect(page.getByText('PAGE-REF-1',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Previous'})).toBeDisabled();
  await page.getByRole('button',{name:'Next'}).click();
  await expect(page.getByText('PAGE-REF-11',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Next'})).toBeDisabled();
  expect(m.requests.some(r=>r.path==='/admin/transactions'&&r.params.page==='2')).toBe(true);
  await page.getByRole('button',{name:'Previous'}).click();
  await expect(page.getByText('PAGE-REF-1',{exact:true})).toBeVisible();
});

test('administrator adds movie with multiple genres, uploaded poster and trailer link',async({page})=>{
  const m=await mock(page);await login(page);await navigate(page,'Movies');
  await page.getByRole('button',{name:'Add movie'}).click();
  await dialog(page).getByLabel('Movie title').fill('Media Demo');
  await dialog(page).getByLabel('Description').fill('A test movie.');
  await dialog(page).getByRole('checkbox',{name:'Action',exact:true}).check();
  await dialog(page).getByRole('checkbox',{name:'Drama',exact:true}).check();
  await dialog(page).getByLabel('Trailer link (optional)').fill('https://youtu.be/abcdefghijk');
  await dialog(page).getByLabel('Upload movie poster').setInputFiles({name:'poster.png',mimeType:'image/png',buffer:Buffer.from('mock')});
  await dialog(page).getByRole('button',{name:'Create movie'}).click();
  await expect(page.getByText('Media Demo',{exact:true})).toBeVisible();
  const created=m.requests.find(r=>r.method==='POST'&&r.path==='/movies');
  expect(created.body.genres).toEqual(['Action','Drama']);
  expect(created.body.trailerUrl).toBe('https://youtu.be/abcdefghijk');
  expect(m.requests.some(r=>r.method==='PUT'&&r.path==='/images/admin/movies/movie-2/poster')).toBeTruthy();
});
